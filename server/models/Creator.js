import mongoose from "mongoose";

const creatorSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    profileUrl: {
      type: String,
      required: true,
      trim: true,
    },
    fullName: {
      type: String,
      default: null,
    },
    email: {
      type: String,
      default: null,
      trim: true,
    },
    phone: {
      type: String,
      default: null,
      trim: true,
    },
    bio: {
      type: String,
      default: null,
    },
    profilePicUrl: {
      type: String,
      default: null,
    },
    isPrivate: {
      type: Boolean,
      default: false,
    },
    followersCount: {
      type: Number,
      required: true,
      default: 0,
      index: true,
    },
    followingCount: {
      type: Number,
      default: null,
    },
    postsCount: {
      type: Number,
      default: null,
    },
    tiers: {
      type: [String],
      enum: ["nano", "micro", "macro", "mega", "A Listers"],
      default: [],
      index: true,
    },
    categories: {
      type: [String],
      default: [],
      index: true,
    },
    languages: {
      type: [String],
      default: [],
      index: true,
    },
    regions: {
      type: [String],
      default: [],
      index: true,
    },
    igCategory: {
      type: String,
      default: null,
    },
    lastScrapedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    rawPayload: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  { timestamps: true }
);

export default mongoose.model("Creator", creatorSchema);