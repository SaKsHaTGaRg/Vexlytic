import crypto from "crypto";
import nodemailer from "nodemailer";

const SECRET = process.env.AUTH_SECRET || "dev-secret-change-in-env";

function hasSmtpConfig() {
  return Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
  );
}

function getTransporter() {
  if (!hasSmtpConfig()) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

export function createEmailActionToken(userId, action) {
  const payload = {
    userId: String(userId),
    action, // "approve" | "reject"
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", SECRET)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyEmailActionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", SECRET)
    .update(encoded)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed.exp || Date.now() > Number(parsed.exp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function notifyAdminNewUser(user) {
  const adminEmail = process.env.ADMIN_NOTIFY_EMAIL;
  const transporter = getTransporter();
  if (!adminEmail || !transporter) return;

  const baseUrl = process.env.APP_BASE_URL || "http://localhost:5000";
  const approveToken = createEmailActionToken(user._id, "approve");
  const rejectToken = createEmailActionToken(user._id, "reject");

  const approveUrl = `${baseUrl}/api/auth/email-action?token=${encodeURIComponent(
    approveToken
  )}`;
  const rejectUrl = `${baseUrl}/api/auth/email-action?token=${encodeURIComponent(
    rejectToken
  )}`;

  await transporter.sendMail({
    from: process.env.SMTP_USER,
    to: adminEmail,
    subject: `VEXLYTIC Account Approval: @${user.username}`,
    html: `
      <p>New account request for <strong>VEXLYTIC</strong>:</p>
      <ul>
        <li><strong>Username:</strong> @${user.username}</li>
        <li><strong>Email:</strong> ${user.email || "Not provided"}</li>
      </ul>
      <p>
        <a href="${approveUrl}" style="padding:10px 16px;background:#264a31;color:#fff;text-decoration:none;border-radius:6px;margin-right:10px;">Approve Account</a>
        <a href="${rejectUrl}" style="padding:10px 16px;background:#b42318;color:#fff;text-decoration:none;border-radius:6px;">Reject</a>
      </p>
    `,
  });
}

export async function notifyUserStatusChange(user, status) {
  const transporter = getTransporter();
  if (!user?.email || !transporter) return;

  const isApproved = status === "approved";
  await transporter.sendMail({
    from: process.env.SMTP_USER,
    to: user.email,
    subject: isApproved
      ? "VEXLYTIC — Your Account Is Approved"
      : "VEXLYTIC — Account Request Update",
    html: isApproved
      ? `<p>Hi <strong>@${user.username}</strong>,</p><p>Your VEXLYTIC account has been approved. You can now sign in with your username and password.</p>`
      : `<p>Hi <strong>@${user.username}</strong>,</p><p>Your VEXLYTIC account request was not approved.</p>`,
  });
}