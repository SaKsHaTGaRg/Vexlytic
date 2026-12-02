import mongoose from "mongoose";

const executionCreatorEntrySchema = new mongoose.Schema(
  {
    creatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Creator",
      default: null,
    },
    creatorName: {
      type: String,
      required: true,
      trim: true,
    },
    creatorHandle: {
      type: String,
      default: "",
      trim: true,
    },
    creatorLink: {
      type: String,
      required: true,
      trim: true,
    },
    deliverable: {
      type: String,
      default: "1 Reel",
      trim: true,
    },
    contentLink: {
      type: String,
      default: "",
      trim: true,
    },
    agreedAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    executionStatus: {
      type: String,
      enum: [
        "Draft",
        "Brief Shared",
        "In Progress",
        "Posted / Live",
        "Completed",
      ],
      default: "In Progress",
    },
    paymentStatus: {
      type: String,
      enum: ["Unpaid", "Invoice Raised", "Paid"],
      default: "Unpaid",
    },
    notes: {
      type: String,
      default: "",
      trim: true,
    },
  },
  { _id: true }
);

const executionSchema = new mongoose.Schema(
  {
    campaignName: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    brandName: {
      type: String,
      default: "",
      trim: true,
    },
    pocName: {
      type: String,
      default: "",
      trim: true,
      index: true,
    },
    productName: {
      type: String,
      default: "",
      trim: true,
      index: true,
    },
    executionDate: {
      type: String,
      default: () => new Date().toISOString().slice(0, 10),
      trim: true,
      index: true,
    },
    notes: {
      type: String,
      default: "",
      trim: true,
    },
    creators: {
      type: [executionCreatorEntrySchema],
      default: [],
    },
    createdBy: {
      type: String,
      default: "",
      trim: true,
    },
  },
  { timestamps: true }
);

export default mongoose.model("Execution", executionSchema);