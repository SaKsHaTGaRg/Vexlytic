import express from "express";
import mongoose from "mongoose";
import Invoice from "../models/Invoice.js";

const router = express.Router();

function sanitizeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((item) => String(item?.description || "").trim())
    .map((item) => {
      const qty = Math.max(0, Number(item.qty) || 0);
      const rate = Math.max(0, Number(item.rate) || 0);
      const computedAmount =
        item.amount !== undefined && item.amount !== ""
          ? Math.max(0, Number(item.amount) || 0)
          : qty * rate;

      return {
        description: String(item.description).trim(),
        creatorName: String(item.creatorName || "").trim(),
        creatorUrl: String(item.creatorUrl || "").trim(),
        qty,
        rate,
        amount: computedAmount,
      };
    });
}

// GET /api/invoices
router.get("/", async (_req, res) => {
  try {
    const invoices = await Invoice.find({}).sort({ updatedAt: -1 }).lean();
    return res.json({ invoices });
  } catch (err) {
    console.error("Fetch invoices error:", err);
    return res.status(500).json({ error: "Failed to load invoices." });
  }
});

// POST /api/invoices
router.post("/", async (req, res) => {
  try {
    const invoiceNumber = String(req.body.invoiceNumber || "").trim();
    if (!invoiceNumber) {
      return res.status(400).json({ error: "Invoice number is required." });
    }

    const items = sanitizeItems(req.body.items);
    const created = await Invoice.create({
      invoiceNumber,
      invoiceDate:
        String(req.body.invoiceDate || "").trim() ||
        new Date().toISOString().slice(0, 10),
      dueDate: String(req.body.dueDate || "").trim(),
      status: ["Draft", "Sent", "Paid", "Overdue"].includes(req.body.status)
        ? req.body.status
        : "Draft",
      fromCompany: String(req.body.fromCompany || "Echove Media").trim(),
      fromDetails: String(req.body.fromDetails || "").trim(),
      billToDetails: String(
        req.body.billToDetails ??
          "Customer Name :- \nContact Person :- \nGSTIN / Tax ID :- \nBilling Address :- "
      ).trim(),
      billToName: String(req.body.billToName || "").trim(),
      billToCompany: String(req.body.billToCompany || "").trim(),
      billToAddress: String(req.body.billToAddress || "").trim(),
      billToTaxId: String(req.body.billToTaxId || "").trim(),
      campaignRef: String(req.body.campaignRef || "").trim(),
      items,
      reimbursementAmount: Number(req.body.reimbursementAmount) || 0,
      reimbursementLabel: String(
        req.body.reimbursementLabel || "Creator / Production Reimbursement"
      ).trim(),
      taxLabel: String(req.body.taxLabel || "IGST").trim() || "IGST",
      taxRate: Math.max(0, Number(req.body.taxRate) || 0),
      currencySymbol: String(req.body.currencySymbol || "₹").trim() || "₹",
      bankDetails: String(req.body.bankDetails || "").trim(),
      signatoryName: String(req.body.signatoryName || "").trim(),
      terms: String(req.body.terms || "").trim(),
      createdBy: req.user?.username || "",
    });

    return res.status(201).json({ invoice: created });
  } catch (err) {
    console.error("Create invoice error:", err);
    return res.status(500).json({ error: "Failed to create invoice." });
  }
});

// PATCH /api/invoices/:id
router.patch("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid invoice ID." });
    }

    const updates = {};
    const fields = [
      "invoiceNumber",
      "invoiceDate",
      "dueDate",
      "status",
      "fromCompany",
      "fromDetails",
      "billToDetails",
      "billToName",
      "billToCompany",
      "billToAddress",
      "billToTaxId",
      "campaignRef",
      "reimbursementLabel",
      "taxLabel",
      "currencySymbol",
      "bankDetails",
      "signatoryName",
      "terms",
    ];

    for (const key of fields) {
      if (req.body[key] !== undefined) {
        updates[key] = String(req.body[key]).trim();
      }
    }
    if (req.body.reimbursementAmount !== undefined) {
      updates.reimbursementAmount = Number(req.body.reimbursementAmount) || 0;
    }
    if (req.body.taxRate !== undefined) {
      updates.taxRate = Math.max(0, Number(req.body.taxRate) || 0);
    }
    if (req.body.items !== undefined) {
      updates.items = sanitizeItems(req.body.items);
    }

    const updated = await Invoice.findByIdAndUpdate(
      id,
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ error: "Invoice not found." });
    }

    return res.json({ invoice: updated });
  } catch (err) {
    console.error("Update invoice error:", err);
    return res.status(500).json({ error: "Failed to update invoice." });
  }
});

// DELETE /api/invoices/:id
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid invoice ID." });
    }

    const deleted = await Invoice.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: "Invoice not found." });
    }

    return res.json({ message: "Deleted invoice.", deletedId: deleted._id });
  } catch (err) {
    console.error("Delete invoice error:", err);
    return res.status(500).json({ error: "Failed to delete invoice." });
  }
});

export default router;