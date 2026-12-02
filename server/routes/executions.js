import express from "express";
import mongoose from "mongoose";
import Execution from "../models/Execution.js";
import Creator from "../models/Creator.js";

const router = express.Router();

const EXECUTION_STATUSES = [
  "Draft",
  "Brief Shared",
  "In Progress",
  "Posted / Live",
  "Completed",
];

const PAYMENT_STATUSES = ["Unpaid", "Invoice Raised", "Paid"];

function escapeRegex(raw) {
  return String(raw || "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeUrl(raw) {
  const val = String(raw || "").trim();
  if (!val) return "";
  if (/^https?:\/\//i.test(val)) return val;
  return `https://${val}`;
}

async function buildCreatorEntry(input) {
  let resolvedCreatorId = null;
  let resolvedName = String(input?.creatorName || "").trim();
  let resolvedHandle = String(input?.creatorHandle || "").trim();
  let resolvedLink = normalizeUrl(input?.creatorLink);

  if (input?.creatorId) {
    if (!mongoose.Types.ObjectId.isValid(input.creatorId)) {
      throw Object.assign(new Error("Invalid creator ID."), { status: 400 });
    }
    const dbCreator = await Creator.findById(input.creatorId).lean();
    if (!dbCreator) {
      throw Object.assign(new Error("Selected creator not found."), {
        status: 404,
      });
    }
    resolvedCreatorId = dbCreator._id;
    if (!resolvedName) resolvedName = dbCreator.fullName || dbCreator.username;
    if (!resolvedHandle) resolvedHandle = dbCreator.username;
    if (!resolvedLink) {
      resolvedLink = normalizeUrl(
        dbCreator.profileUrl || `https://www.instagram.com/${dbCreator.username}/`
      );
    }
  }

  if (!resolvedName || !resolvedLink) {
    throw Object.assign(
      new Error(
        "Select a creator from the database or provide both Creator Name and Link."
      ),
      { status: 400 }
    );
  }

  const cleanStatus = EXECUTION_STATUSES.includes(input?.executionStatus)
    ? input.executionStatus
    : "In Progress";
  const cleanPayment = PAYMENT_STATUSES.includes(input?.paymentStatus)
    ? input.paymentStatus
    : "Unpaid";

  return {
    creatorId: resolvedCreatorId,
    creatorName: resolvedName,
    creatorHandle: resolvedHandle.replace(/^@+/, ""),
    creatorLink: resolvedLink,
    deliverable: String(input?.deliverable || "1 Reel").trim() || "1 Reel",
    contentLink: normalizeUrl(input?.contentLink),
    agreedAmount: Math.max(0, Number(input?.agreedAmount) || 0),
    executionStatus: cleanStatus,
    paymentStatus: cleanPayment,
    notes: String(input?.notes || "").trim(),
  };
}

// GET /api/executions
router.get("/", async (req, res) => {
  try {
    const { status, paymentStatus, search, poc, product, date, month } =
      req.query;
    const andClauses = [];

    if (status && status !== "all") {
      andClauses.push({ "creators.executionStatus": String(status) });
    }
    if (paymentStatus && paymentStatus !== "all") {
      andClauses.push({ "creators.paymentStatus": String(paymentStatus) });
    }
    if (poc && String(poc).trim()) {
      andClauses.push({ pocName: new RegExp(escapeRegex(poc), "i") });
    }
    if (product && String(product).trim()) {
      andClauses.push({ productName: new RegExp(escapeRegex(product), "i") });
    }
    if (date && String(date).trim()) {
      andClauses.push({ executionDate: String(date).trim() });
    }
    if (month && String(month).trim()) {
      const m = String(month).trim();
      andClauses.push({
        $or: [
          { executionDate: new RegExp(`^${escapeRegex(m)}`) },
          { createdAt: { $gte: new Date(`${m}-01T00:00:00.000Z`) } },
        ],
      });
    }
    if (search && String(search).trim()) {
      const q = new RegExp(escapeRegex(search), "i");
      andClauses.push({
        $or: [
          { campaignName: q },
          { brandName: q },
          { pocName: q },
          { productName: q },
          { executionDate: q },
          { notes: q },
          { "creators.creatorName": q },
          { "creators.creatorHandle": q },
          { "creators.deliverable": q },
        ],
      });
    }

    const filter = andClauses.length > 0 ? { $and: andClauses } : {};
    const executions = await Execution.find(filter).sort({ createdAt: -1 }).lean();
    return res.json({ executions });
  } catch (err) {
    console.error("Fetch executions error:", err);
    return res.status(500).json({ error: "Failed to load executions." });
  }
});

// POST /api/executions
router.post("/", async (req, res) => {
  try {
    const cleanCampaign = String(req.body.campaignName || "").trim();
    if (!cleanCampaign) {
      return res.status(400).json({ error: "Campaign name is required." });
    }

    const rawCreatorsList =
      Array.isArray(req.body.creators) && req.body.creators.length > 0
        ? req.body.creators
        : [req.body];

    const entries = [];
    for (const item of rawCreatorsList) {
      entries.push(await buildCreatorEntry(item));
    }

    const created = await Execution.create({
      campaignName: cleanCampaign,
      brandName: String(req.body.brandName || "").trim(),
      pocName: String(req.body.pocName || "").trim(),
      productName: String(req.body.productName || "").trim(),
      executionDate:
        String(req.body.executionDate || "").trim() ||
        new Date().toISOString().slice(0, 10),
      notes: String(req.body.notes || "").trim(),
      creators: entries,
      createdBy: req.user?.username || "",
    });

    return res.status(201).json({ execution: created });
  } catch (err) {
    console.error("Create execution error:", err);
    return res
      .status(err.status || 500)
      .json({ error: err.message || "Failed to create execution." });
  }
});

// POST /api/executions/:id/creators
router.post("/:id/creators", async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid execution ID." });
    }

    const entry = await buildCreatorEntry(req.body);
    const updated = await Execution.findByIdAndUpdate(
      id,
      { $push: { creators: entry } },
      { returnDocument: "after", runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ error: "Execution not found." });
    }

    return res.status(201).json({ execution: updated });
  } catch (err) {
    console.error("Append execution creator error:", err);
    return res
      .status(err.status || 500)
      .json({ error: err.message || "Failed to add creator to execution." });
  }
});

// PATCH /api/executions/:id/creators/:entryId
router.patch("/:id/creators/:entryId", async (req, res) => {
  try {
    const { id, entryId } = req.params;
    if (
      !mongoose.Types.ObjectId.isValid(id) ||
      !mongoose.Types.ObjectId.isValid(entryId)
    ) {
      return res.status(400).json({ error: "Invalid ID." });
    }

    const setFields = {};
    const {
      creatorName,
      creatorHandle,
      creatorLink,
      deliverable,
      contentLink,
      agreedAmount,
      executionStatus,
      paymentStatus,
      notes,
    } = req.body;

    if (creatorName !== undefined) {
      const val = String(creatorName).trim();
      if (!val) {
        return res.status(400).json({ error: "Creator name cannot be empty." });
      }
      setFields["creators.$.creatorName"] = val;
    }
    if (creatorHandle !== undefined) {
      setFields["creators.$.creatorHandle"] = String(creatorHandle)
        .trim()
        .replace(/^@+/, "");
    }
    if (creatorLink !== undefined) {
      const val = normalizeUrl(creatorLink);
      if (!val) {
        return res.status(400).json({ error: "Creator link cannot be empty." });
      }
      setFields["creators.$.creatorLink"] = val;
    }
    if (deliverable !== undefined) {
      setFields["creators.$.deliverable"] = String(deliverable).trim();
    }
    if (contentLink !== undefined) {
      setFields["creators.$.contentLink"] = normalizeUrl(contentLink);
    }
    if (agreedAmount !== undefined) {
      setFields["creators.$.agreedAmount"] = Math.max(
        0,
        Number(agreedAmount) || 0
      );
    }
    if (executionStatus !== undefined) {
      if (!EXECUTION_STATUSES.includes(executionStatus)) {
        return res.status(400).json({ error: "Invalid execution status." });
      }
      setFields["creators.$.executionStatus"] = executionStatus;
    }
    if (paymentStatus !== undefined) {
      if (!PAYMENT_STATUSES.includes(paymentStatus)) {
        return res.status(400).json({ error: "Invalid payment status." });
      }
      setFields["creators.$.paymentStatus"] = paymentStatus;
    }
    if (notes !== undefined) {
      setFields["creators.$.notes"] = String(notes).trim();
    }

    const updated = await Execution.findOneAndUpdate(
      { _id: id, "creators._id": entryId },
      { $set: setFields },
      { returnDocument: "after", runValidators: true }
    );

    if (!updated) {
      return res
        .status(404)
        .json({ error: "Execution creator entry not found." });
    }

    return res.json({ execution: updated });
  } catch (err) {
    console.error("Update execution creator error:", err);
    return res.status(500).json({ error: "Failed to update creator entry." });
  }
});

// DELETE /api/executions/:id/creators/:entryId
router.delete("/:id/creators/:entryId", async (req, res) => {
  try {
    const { id, entryId } = req.params;
    if (
      !mongoose.Types.ObjectId.isValid(id) ||
      !mongoose.Types.ObjectId.isValid(entryId)
    ) {
      return res.status(400).json({ error: "Invalid ID." });
    }

    const updated = await Execution.findByIdAndUpdate(
      id,
      { $pull: { creators: { _id: entryId } } },
      { returnDocument: "after" }
    );

    if (!updated) {
      return res.status(404).json({ error: "Execution not found." });
    }

    return res.json({ execution: updated });
  } catch (err) {
    console.error("Remove execution creator error:", err);
    return res.status(500).json({ error: "Failed to remove creator entry." });
  }
});

// PATCH /api/executions/:id
router.patch("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid execution ID." });
    }

    const updates = {};
    if (req.body.campaignName !== undefined) {
      const val = String(req.body.campaignName).trim();
      if (!val) {
        return res.status(400).json({ error: "Campaign name cannot be empty." });
      }
      updates.campaignName = val;
    }
    if (req.body.brandName !== undefined) {
      updates.brandName = String(req.body.brandName).trim();
    }
    if (req.body.pocName !== undefined) {
      updates.pocName = String(req.body.pocName).trim();
    }
    if (req.body.productName !== undefined) {
      updates.productName = String(req.body.productName).trim();
    }
    if (req.body.executionDate !== undefined) {
      updates.executionDate = String(req.body.executionDate).trim();
    }
    if (req.body.notes !== undefined) {
      updates.notes = String(req.body.notes).trim();
    }

    const updated = await Execution.findByIdAndUpdate(
      id,
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ error: "Execution not found." });
    }

    return res.json({ execution: updated });
  } catch (err) {
    console.error("Update execution error:", err);
    return res.status(500).json({ error: "Failed to update execution." });
  }
});

// DELETE /api/executions/:id
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid execution ID." });
    }

    const deleted = await Execution.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: "Execution not found." });
    }

    return res.json({ message: "Deleted execution.", deletedId: deleted._id });
  } catch (err) {
    console.error("Delete execution error:", err);
    return res.status(500).json({ error: "Failed to delete execution." });
  }
});

export default router;