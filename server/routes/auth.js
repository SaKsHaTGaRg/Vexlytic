import express from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import User from "../models/User.js";
import {
  signSessionToken,
  requireAuth,
  requireAdmin,
} from "../middleware/authMiddleware.js";
import {
  notifyAdminNewUser,
  notifyUserStatusChange,
  verifyEmailActionToken,
} from "../services/emailService.js";

const router = express.Router();
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash || "").split(":");
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export async function ensureAdminAccount() {
  const adminUsername = (process.env.ADMIN_USERNAME || "echovemedia")
    .trim()
    .toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) return;

  const existing = await User.findOne({ username: adminUsername });
  if (!existing) {
    await User.create({
      username: adminUsername,
      passwordHash: hashPassword(adminPassword),
      role: "admin",
      status: "approved",
    });
  } else {
    existing.role = "admin";
    existing.status = "approved";
    await existing.save();
  }
}

// POST /api/auth/register -> Creates pending account (requires admin approval)
router.post("/register", async (req, res) => {
  try {
    const cleanUsername = String(req.body.username || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");
    const rawEmail = String(req.body.email || "").trim().toLowerCase();
    const email = rawEmail || null;

    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
      return res.status(400).json({
        error:
          "Username must be 3–40 characters (letters, numbers, dot, underscore, or hyphen).",
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        error: "Password must be at least 6 characters.",
      });
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }

    const existing = await User.findOne({ username: cleanUsername });
    if (existing) {
      return res.status(409).json({ error: "Username is already taken." });
    }

    const isDesignatedAdmin =
      cleanUsername ===
      String(process.env.ADMIN_USERNAME || "echovemedia")
        .trim()
        .toLowerCase();

    const user = await User.create({
      username: cleanUsername,
      email,
      passwordHash: hashPassword(password),
      role: isDesignatedAdmin ? "admin" : "member",
      status: isDesignatedAdmin ? "approved" : "pending",
    });

    if (!isDesignatedAdmin) {
      notifyAdminNewUser(user).catch((err) =>
        console.error("Admin email alert failed:", err.message)
      );
      return res.status(201).json({
        pending: true,
        message:
          "Account request sent to admin. You will be notified once approved.",
        user: {
          id: user._id,
          username: user.username,
          email: user.email,
          role: user.role,
          status: user.status,
        },
      });
    }

    const { token, expiresAt } = signSessionToken(
      { userId: String(user._id), username: user.username, role: user.role },
      SESSION_TTL_SECONDS
    );

    return res.status(201).json({
      token,
      expiresAt,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        status: user.status,
      },
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: "Username already exists." });
    }
    console.error("Register error:", err);
    return res.status(500).json({ error: "Failed to register user." });
  }
});

// POST /api/auth/login -> Allows login only if status === "approved"
router.post("/login", async (req, res) => {
  try {
    const cleanUsername = String(req.body.username || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");

    if (!cleanUsername || !password) {
      return res
        .status(400)
        .json({ error: "Username and password are required." });
    }

    const user = await User.findOne({ username: cleanUsername });
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    if (user.status !== "approved") {
      return res.status(403).json({
        error:
          user.status === "rejected"
            ? "Account request was rejected by admin."
            : "Account pending admin approval.",
        status: user.status,
      });
    }

    const { token, expiresAt } = signSessionToken(
      { userId: String(user._id), username: user.username, role: user.role },
      SESSION_TTL_SECONDS
    );

    return res.status(200).json({
      token,
      expiresAt,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        status: user.status,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ error: "Failed to sign in." });
  }
});

// GET /api/auth/email-action?token=... -> One-click approval/rejection from admin email
router.get("/email-action", async (req, res) => {
  const tokenData = verifyEmailActionToken(req.query.token);
  if (!tokenData || !mongoose.Types.ObjectId.isValid(tokenData.userId)) {
    return res.status(400).send("<h3>Invalid or expired approval link.</h3>");
  }

  const nextStatus = tokenData.action === "approve" ? "approved" : "rejected";
  const user = await User.findByIdAndUpdate(
    tokenData.userId,
    { $set: { status: nextStatus } },
    { returnDocument: "after" }
  );

  if (!user) {
    return res.status(404).send("<h3>User not found.</h3>");
  }

  notifyUserStatusChange(user, nextStatus).catch((err) =>
    console.error("User notification email failed:", err.message)
  );

  return res.send(
    `<h3>VEXLYTIC: @${user.username} is now <strong>${nextStatus}</strong>.</h3>`
  );
});

// GET /api/auth/users -> Admin list of account requests/users
router.get("/users", requireAuth, requireAdmin, async (_req, res) => {
  try {
    const users = await User.find({})
      .select("-passwordHash")
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ users });
  } catch (err) {
    console.error("Fetch users error:", err);
    return res.status(500).json({ error: "Failed to load users." });
  }
});

// PATCH /api/auth/users/:id/status -> Admin approves or rejects a user + notifies email if present
router.patch("/users/:id/status", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid user ID." });
    }
    if (!["approved", "rejected", "pending"].includes(status)) {
      return res.status(400).json({ error: "Invalid status." });
    }

    const user = await User.findByIdAndUpdate(
      id,
      { $set: { status } },
      { returnDocument: "after" }
    ).select("-passwordHash");

    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    if (status === "approved" || status === "rejected") {
      notifyUserStatusChange(user, status).catch((err) =>
        console.error("User notification email failed:", err.message)
      );
    }

    return res.json({ user });
  } catch (err) {
    console.error("Update user status error:", err);
    return res.status(500).json({ error: "Failed to update user status." });
  }
});

router.post("/logout", (_req, res) => {
  return res.json({ message: "Signed out successfully." });
});

export default router;