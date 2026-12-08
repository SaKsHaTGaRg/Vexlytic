import express from "express";
import mongoose from "mongoose";
import Creator from "../models/Creator.js";
import Category from "../models/Category.js";
import { requireAdmin } from "../middleware/authMiddleware.js";
import {
  normalizeProfileInput,
  fetchInstagramProfile,
} from "../services/apifyService.js";

const router = express.Router();

const TIER_OPTIONS = ["nano", "micro", "macro", "mega", "A Listers"];
const STALE_DAYS_DEFAULT = 30;

const INDIAN_LANGUAGES = [
  "Hindi",
  "English",
  "Bengali",
  "Marathi",
  "Telugu",
  "Tamil",
  "Gujarati",
  "Urdu",
  "Kannada",
  "Odia",
  "Malayalam",
  "Punjabi",
  "Assamese",
  "Maithili",
  "Santali",
  "Kashmiri",
  "Nepali",
  "Sindhi",
  "Konkani",
  "Dogri",
  "Manipuri (Meitei)",
  "Bodo",
  "Sanskrit",
  "Bhojpuri",
  "Rajasthani",
  "Haryanvi",
  "Chhattisgarhi",
  "Marwari",
  "Tulu",
  "Other",
];

const REGION_OPTIONS = [
  "North",
  "South",
  "East",
  "West",
  "Central",
  "North-East",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Delhi NCR",
  "Jammu & Kashmir",
  "Ladakh",
  "Chandigarh",
  "Puducherry",
];

const BIO_LOCATION_MAP = [
  { keywords: ["mumbai", "pune", "nagpur", "maharashtra"], regions: ["Maharashtra", "West"] },
  { keywords: ["delhi", "new delhi", "ncr", "noida", "gurgaon", "gurugram"], regions: ["Delhi NCR", "North"] },
  { keywords: ["bengaluru", "bangalore", "mysore", "karnataka"], regions: ["Karnataka", "South"] },
  { keywords: ["chennai", "coimbatore", "madurai", "tamil nadu", "tamilnadu"], regions: ["Tamil Nadu", "South"] },
  { keywords: ["hyderabad", "telangana"], regions: ["Telangana", "South"] },
  { keywords: ["kolkata", "calcutta", "west bengal"], regions: ["West Bengal", "East"] },
  { keywords: ["ahmedabad", "surat", "vadodara", "gujarat"], regions: ["Gujarat", "West"] },
  { keywords: ["jaipur", "udaipur", "jodhpur", "rajasthan"], regions: ["Rajasthan", "North"] },
  { keywords: ["chandigarh", "amritsar", "ludhiana", "punjab"], regions: ["Punjab", "North"] },
  { keywords: ["kochi", "trivandrum", "kerala"], regions: ["Kerala", "South"] },
  { keywords: ["lucknow", "kanpur", "varanasi", "uttar pradesh"], regions: ["Uttar Pradesh", "North"] },
  { keywords: ["indore", "bhopal", "madhya pradesh"], regions: ["Madhya Pradesh", "Central"] },
  { keywords: ["patna", "bihar"], regions: ["Bihar", "East"] },
  { keywords: ["bhubaneswar", "odisha", "orissa"], regions: ["Odisha", "East"] },
  { keywords: ["guwahati", "assam"], regions: ["Assam", "North-East"] },
  { keywords: ["goa"], regions: ["Goa", "West"] },
];

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractSearchHandle(rawQuery) {
  const trimmed = String(rawQuery || "").trim();
  if (!trimmed) return "";
  const withoutQuery = trimmed.split("?")[0];

  const igMatch = withoutQuery.match(/instagram\.com\/(?:_u\/)?([^/?#]+)/i);
  if (igMatch) {
    return igMatch[1].replace(/^@/, "").trim().toLowerCase();
  }

  const ytMatch = withoutQuery.match(/youtube\.com\/(?:@|c\/|channel\/|user\/)?([^/?#]+)/i);
  if (ytMatch) {
    return ytMatch[1].replace(/^@/, "").trim().toLowerCase();
  }

  return trimmed.replace(/^@/, "").trim().toLowerCase();
}

function normalizeEditableUsername(rawUsername) {
  const val = String(rawUsername || "").trim();
  if (!val) return "";
  const withoutQuery = val.split("?")[0];
  const igMatch = withoutQuery.match(/instagram\.com\/(?:_u\/)?([^/?#]+)/i);
  if (igMatch) {
    return igMatch[1].replace(/^@/, "").trim().toLowerCase();
  }
  return withoutQuery.replace(/^@/, "").trim().toLowerCase();
}

function normalizeEditableProfileUrl(rawUrl, fallbackUsername = "") {
  const val = String(rawUrl || "").trim();
  if (!val) {
    return fallbackUsername ? `https://www.instagram.com/${fallbackUsername}/` : "";
  }
  if (/^https?:\/\//i.test(val)) {
    return val;
  }
  const cleanHandle = val.replace(/^@/, "").trim().toLowerCase();
  return cleanHandle ? `https://www.instagram.com/${cleanHandle}/` : "";
}

function detectRegionsFromBio(bio) {
  const text = String(bio || "").toLowerCase();
  if (!text) return [];
  const detected = new Set();

  for (const state of REGION_OPTIONS) {
    const regex = new RegExp(`\\b${escapeRegex(state.toLowerCase())}\\b`, "i");
    if (regex.test(text)) {
      detected.add(state);
    }
  }

  for (const entry of BIO_LOCATION_MAP) {
    if (
      entry.keywords.some((kw) =>
        new RegExp(`\\b${escapeRegex(kw)}\\b`, "i").test(text)
      )
    ) {
      entry.regions.forEach((r) => detected.add(r));
    }
  }

  return Array.from(detected);
}

export function roundFollowersClean(followersCount) {
  const count = Math.max(0, Math.floor(Number(followersCount) || 0));
  if (count < 1_000) return count;
  if (count < 100_000) return Math.floor(count / 1_000) * 1_000;
  return Math.floor(count / 10_000) * 10_000;
}

function computeFollowerTier(followersCount) {
  const count = Number(followersCount) || 0;
  if (count < 15_000) return "nano";
  if (count < 80_000) return "micro";
  if (count < 500_000) return "macro";
  if (count < 999_999) return "mega";
  return "A Listers";
}

function normalizeStringArray(input) {
  const arr = Array.isArray(input)
    ? input
    : typeof input === "string"
    ? input.split(",")
    : [];

  const seen = new Set();
  const clean = [];

  for (const item of arr) {
    const val = String(item || "").trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      clean.push(val);
    }
  }
  return clean;
}

function normalizeTiersArray(input) {
  const raw = normalizeStringArray(input);
  return raw.filter((item) => TIER_OPTIONS.includes(item));
}

function cleanOptionalContact(val) {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isCreatorStale(creator, days = STALE_DAYS_DEFAULT) {
  const referenceDate = creator.lastScrapedAt || creator.updatedAt;
  if (!referenceDate) return true;
  const ageMs = Date.now() - new Date(referenceDate).getTime();
  return ageMs > days * 24 * 60 * 60 * 1000;
}

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

// GET /api/creators/options
router.get("/options", async (_req, res) => {
  try {
    const [catDocs, creatorCats, dbLanguages, dbRegions] = await Promise.all([
      Category.find({}).sort({ name: 1 }).lean(),
      Creator.distinct("categories"),
      Creator.distinct("languages"),
      Creator.distinct("regions"),
    ]);

    return res.json({
      categories: normalizeStringArray([
        ...catDocs.map((c) => c.name),
        ...creatorCats,
      ]),
      languages: normalizeStringArray([...INDIAN_LANGUAGES, ...dbLanguages]),
      regions: normalizeStringArray([...REGION_OPTIONS, ...dbRegions]),
      tiers: TIER_OPTIONS,
    });
  } catch (err) {
    console.error("Options fetch error:", err);
    return res.status(500).json({ error: "Failed to load dropdown options." });
  }
});

// POST /api/creators/categories
router.post("/categories", requireAdmin, async (req, res) => {
  try {
    const { name, names } = req.body;
    const rawList = Array.isArray(names) ? names : name ? [name] : [];
    const cleanedNames = normalizeStringArray(rawList);

    if (cleanedNames.length === 0) {
      return res.status(400).json({ error: "Please provide a category name." });
    }

    const savedCategories = [];
    for (const catName of cleanedNames) {
      const slug = catName.toLowerCase();
      const doc = await Category.findOneAndUpdate(
        { slug },
        { $setOnInsert: { name: catName, slug } },
        { upsert: true, returnDocument: "after" }
      );
      savedCategories.push(doc);
    }

    const allCategories = await Category.find({}).sort({ name: 1 }).lean();
    return res.status(201).json({
      category: savedCategories[0],
      categories: allCategories.map((c) => c.name),
    });
  } catch (err) {
    console.error("Add category error:", err);
    return res
      .status(500)
      .json({ error: err.message || "Failed to add category." });
  }
});

// POST /api/creators/refresh-stale
router.post("/refresh-stale", async (req, res) => {
  try {
    const days = Math.max(1, Number(req.body?.days) || STALE_DAYS_DEFAULT);
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const staleCreators = await Creator.find({
      $or: [
        { lastScrapedAt: { $lte: cutoff } },
        { lastScrapedAt: { $exists: false } },
      ],
    }).limit(15);

    let updatedCount = 0;
    for (const doc of staleCreators) {
      try {
        const scraped = await fetchInstagramProfile(doc.profileUrl, doc.username);
        if (!scraped.isPrivate) {
          doc.followersCount = roundFollowersClean(scraped.followersCount);
          doc.followingCount = scraped.followingCount;
          doc.postsCount = scraped.postsCount;
          doc.fullName = scraped.fullName || doc.fullName;
          doc.bio = scraped.bio ?? doc.bio;
          doc.profilePicUrl = scraped.profilePicUrl || doc.profilePicUrl;
          doc.lastScrapedAt = new Date();
          doc.rawPayload = scraped.rawPayload;
          await doc.save();
          updatedCount += 1;
        }
      } catch (scrapeErr) {
        console.error(`Failed refreshing @${doc.username}:`, scrapeErr.message);
      }
    }

    return res.json({
      refreshedCount: updatedCount,
      checkedCount: staleCreators.length,
      days,
    });
  } catch (err) {
    console.error("Refresh stale error:", err);
    return res.status(500).json({ error: "Failed to refresh stale creators." });
  }
});

// POST /api/creators/analyze
router.post("/analyze", async (req, res) => {
  try {
    const {
      url,
      profileUrl,
      email,
      phone,
      categories = [],
      languages = [],
      tiers = [],
      regions = [],
      forceRefresh = false,
    } = req.body;

    const { username, profileUrl: cleanUrl } = normalizeProfileInput(
      url || profileUrl
    );

    const cleanCategories = normalizeStringArray(categories);
    const cleanLanguages = normalizeStringArray(languages);
    const cleanTiers = normalizeTiersArray(tiers);
    const cleanRegions = normalizeStringArray(regions);
    const cleanEmail = cleanOptionalContact(email);
    const cleanPhone = cleanOptionalContact(phone);

    if (cleanCategories.length === 0) {
      return res.status(400).json({
        error: "Please select at least one category / niche.",
      });
    }

    if (cleanLanguages.length === 0) {
      return res.status(400).json({
        error: "Please select at least one language.",
      });
    }

    const existing = await Creator.findOne({ username });
    const shouldScrape =
      !existing || Boolean(forceRefresh) || isCreatorStale(existing);

    if (existing && !shouldScrape) {
      existing.categories = normalizeStringArray([
        ...existing.categories,
        ...cleanCategories,
      ]);
      existing.languages = normalizeStringArray([
        ...existing.languages,
        ...cleanLanguages,
      ]);
      if (cleanTiers.length > 0) {
        existing.tiers = normalizeStringArray([
          ...(existing.tiers || []),
          ...cleanTiers,
        ]);
      }
      if (cleanEmail !== null) existing.email = cleanEmail;
      if (cleanPhone !== null) existing.phone = cleanPhone;

      const bioRegions = detectRegionsFromBio(existing.bio);
      existing.regions = normalizeStringArray([
        ...(existing.regions || []),
        ...cleanRegions,
        ...bioRegions,
      ]);
      existing.followersCount = roundFollowersClean(existing.followersCount);

      await existing.save();
      const obj = existing.toObject();
      delete obj.rawPayload;
      return res.status(200).json({ creator: obj, cached: true });
    }

    const scraped = await fetchInstagramProfile(cleanUrl, username);

    if (scraped.isPrivate) {
      return res.status(400).json({
        error:
          "This Instagram profile is private. Only public profiles can be analyzed.",
      });
    }

    const finalUsername = scraped.username || username;
    const roundedFollowers = roundFollowersClean(scraped.followersCount);
    const resolvedTiers =
      cleanTiers.length > 0
        ? cleanTiers
        : existing?.tiers?.length > 0
        ? existing.tiers
        : [computeFollowerTier(roundedFollowers)];

    const bioRegions = detectRegionsFromBio(scraped.bio);
    const resolvedRegions = normalizeStringArray([
      ...(existing?.regions || []),
      ...cleanRegions,
      ...bioRegions,
    ]);

    const mergedCategories = existing
      ? normalizeStringArray([...existing.categories, ...cleanCategories])
      : cleanCategories;

    const mergedLanguages = existing
      ? normalizeStringArray([...existing.languages, ...cleanLanguages])
      : cleanLanguages;

    const creator = await Creator.findOneAndUpdate(
      { username: finalUsername },
      {
        $set: {
          username: finalUsername,
          profileUrl: scraped.profileUrl,
          fullName: scraped.fullName,
          email: cleanEmail !== null ? cleanEmail : existing?.email ?? null,
          phone: cleanPhone !== null ? cleanPhone : existing?.phone ?? null,
          bio: scraped.bio,
          profilePicUrl: scraped.profilePicUrl,
          isPrivate: scraped.isPrivate,
          followersCount: roundedFollowers,
          followingCount: scraped.followingCount,
          postsCount: scraped.postsCount,
          tiers: resolvedTiers,
          categories: mergedCategories,
          languages: mergedLanguages,
          regions: resolvedRegions,
          igCategory: scraped.igCategory,
          lastScrapedAt: new Date(),
          rawPayload: scraped.rawPayload,
        },
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );

    const creatorObj = creator.toObject();
    delete creatorObj.rawPayload;

    return res.status(200).json({ creator: creatorObj, cached: false });
  } catch (err) {
    console.error("Analyze error:", err);
    return res.status(500).json({
      error: err.message || "Failed to save creator.",
    });
  }
});

// GET /api/creators
router.get("/", async (req, res) => {
  try {
    const { category, language, tier, region, search } = req.query;
    const filter = {};

    if (category && category !== "all") {
      filter.categories = new RegExp(`^${escapeRegex(String(category))}$`, "i");
    }

    if (language && language !== "all") {
      filter.languages = new RegExp(`^${escapeRegex(String(language))}$`, "i");
    }

    if (tier && tier !== "all") {
      filter.tiers = new RegExp(`^${escapeRegex(String(tier))}$`, "i");
    }

    if (region && region !== "all") {
      filter.regions = new RegExp(`^${escapeRegex(String(region))}$`, "i");
    }

    if (search && String(search).trim()) {
      const rawQuery = String(search).trim();
      const rawRegex = new RegExp(escapeRegex(rawQuery), "i");
      const handleQuery = extractSearchHandle(rawQuery);
      const handleRegex = handleQuery
        ? new RegExp(escapeRegex(handleQuery), "i")
        : rawRegex;

      filter.$or = [
        { username: handleRegex },
        { username: rawRegex },
        { fullName: rawRegex },
        { profileUrl: handleRegex },
        { profileUrl: rawRegex },
        { email: rawRegex },
        { phone: rawRegex },
        { bio: rawRegex },
        { categories: rawRegex },
        { languages: rawRegex },
        { tiers: rawRegex },
        { regions: rawRegex },
      ];
    }

    const creators = await Creator.find(filter)
      .select("-rawPayload")
      .sort({ createdAt: -1 });

    return res.json({ creators });
  } catch (err) {
    console.error("Fetch creators error:", err);
    return res
      .status(500)
      .json({ error: "Failed to fetch creators from database." });
  }
});

// PATCH /api/creators/:id -> Independent partial field updates
router.patch("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid creator ID." });
    }

    const existingCreator = await Creator.findById(id).lean();
    if (!existingCreator) {
      return res.status(404).json({ error: "Creator not found." });
    }

    const {
      username,
      profileUrl,
      categories,
      languages,
      tiers,
      regions,
      email,
      phone,
      fullName,
      bio,
      followersCount,
    } = req.body;

    const updates = {};

    if (username !== undefined) {
      const cleanUsername = normalizeEditableUsername(username);
      if (!cleanUsername) {
        return res.status(400).json({ error: "Username cannot be empty." });
      }

      const duplicate = await Creator.findOne({
        _id: { $ne: existingCreator._id },
        username: new RegExp(`^${escapeRegex(cleanUsername)}$`, "i"),
      }).lean();

      if (duplicate) {
        return res.status(409).json({
          error: `Username @${cleanUsername} is already used by another creator.`,
        });
      }

      updates.username = cleanUsername;
      if (profileUrl === undefined) {
        updates.profileUrl = `https://www.instagram.com/${cleanUsername}/`;
      }
    }

    if (profileUrl !== undefined) {
      const targetHandle = updates.username || existingCreator.username;
      const cleanProfileUrl = normalizeEditableProfileUrl(
        profileUrl,
        targetHandle
      );
      if (!cleanProfileUrl) {
        return res.status(400).json({ error: "Profile URL cannot be empty." });
      }
      updates.profileUrl = cleanProfileUrl;
    }

    if (categories !== undefined) {
      updates.categories = normalizeStringArray(categories);
    }

    if (languages !== undefined) {
      updates.languages = normalizeStringArray(languages);
    }

    if (tiers !== undefined) {
      updates.tiers = normalizeTiersArray(tiers);
    }

    if (regions !== undefined) {
      updates.regions = normalizeStringArray(regions);
    }

    if (email !== undefined) {
      updates.email = cleanOptionalContact(email);
    }

    if (phone !== undefined) {
      updates.phone = cleanOptionalContact(phone);
    }

    if (fullName !== undefined) {
      updates.fullName =
        fullName === null || String(fullName).trim() === ""
          ? null
          : String(fullName).trim();
    }

    if (bio !== undefined) {
      updates.bio =
        bio === null || String(bio).trim() === ""
          ? null
          : String(bio).trim();
    }

    if (followersCount !== undefined) {
      const parsedFollowers = Number(followersCount);
      if (Number.isNaN(parsedFollowers) || parsedFollowers < 0) {
        return res
          .status(400)
          .json({ error: "followersCount must be a non-negative number." });
      }
      updates.followersCount = roundFollowersClean(parsedFollowers);
    }

    if (Object.keys(updates).length === 0) {
      return res
        .status(400)
        .json({ error: "No valid fields provided to update." });
    }

    const updated = await Creator.findByIdAndUpdate(
      id,
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    ).select("-rawPayload");

    return res.status(200).json({ creator: updated });
  } catch (err) {
    if (err?.code === 11000) {
      return res
        .status(409)
        .json({ error: "Another creator already has this username." });
    }
    console.error("Update creator error:", err);
    return res
      .status(500)
      .json({ error: err.message || "Failed to update creator." });
  }
});

// DELETE /api/creators/:id
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid creator ID." });
    }

    const deleted = await Creator.findByIdAndDelete(id).select("-rawPayload");
    if (!deleted) {
      return res.status(404).json({ error: "Creator not found." });
    }

    return res.status(200).json({
      message: `Deleted @${deleted.username} successfully.`,
      deletedId: deleted._id,
    });
  } catch (err) {
    console.error("Delete creator error:", err);
    return res.status(500).json({ error: "Failed to delete creator." });
  }
});

function isYouTubeChannelId(val) {
  return /^uc[a-z0-9_-]{20,}$/i.test(String(val || "").trim());
}

function extractYouTubeChannelId(rawUrl) {
  const match = String(rawUrl || "")
    .split("?")[0]
    .match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]+)/i);
  return match ? match[1].toLowerCase() : "";
}

function parseCsvRow(line) {
  const cols = [];
  let cur = "";
  let quotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        quotes = !quotes;
      }
    } else if (ch === "," && !quotes) {
      cols.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

// POST /api/creators/import-csv (body: { csvText } or { filePath })
router.post("/import-csv", requireAdmin, async (req, res) => {
  try {
    let content = req.body?.csvText;
    if (!content && req.body?.filePath) {
      const fs = await import("fs");
      content = fs.readFileSync(req.body.filePath, "utf8");
    }
    if (!content) {
      return res.status(400).json({ error: "Provide csvText or filePath." });
    }

    const lines = content
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .split("\n")
      .filter((l) => l.trim());

    if (lines.length < 2) {
      return res.status(400).json({ error: "CSV is empty." });
    }

    const headers = parseCsvRow(lines[0]).map((h) =>
      h.replace(/^\uFEFF/, "").toLowerCase().trim()
    );

    let updated = 0;

    for (const line of lines.slice(1)) {
      const vals = parseCsvRow(line);
      const row = {};
      headers.forEach((h, idx) => {
        row[h] = vals[idx] ?? "";
      });

      const rawName = (row["creator names"] || row["name"] || "").trim();
      const rawUrl = (
        row["instagram url"] ||
        row["profile url"] ||
        row["youtube link"] ||
        row["url"] ||
        ""
      ).trim();

      if (!rawUrl && !rawName) continue;
      if (!rawName || isYouTubeChannelId(rawName)) continue;

      const cleanUrl = rawUrl.split("?")[0].replace(/\/+$/, "");
      const ytChannelId = extractYouTubeChannelId(cleanUrl);

      const query = {
        $or: [
          ...(cleanUrl
            ? [{ profileUrl: new RegExp(`^${escapeRegex(cleanUrl)}/?$`, "i") }]
            : []),
          ...(ytChannelId ? [{ username: ytChannelId }] : []),
        ],
      };

      const setFields = {
        fullName: rawName,
      };

      const followersNum = Number(String(row["followers"] || "").replace(/,/g, ""));
      if (Number.isFinite(followersNum) && followersNum > 0) {
        setFields.followersCount = roundFollowersClean(followersNum);
      }

      const rawContact = (row["contact"] || row["contact details"] || "").trim();
      if (rawContact) {
        const emailMatch = rawContact.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
        const phonePart = rawContact
          .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "")
          .replace(/\|/g, " ")
          .trim();
        if (emailMatch) setFields.email = emailMatch[0].toLowerCase();
        if (phonePart) setFields.phone = phonePart;
      }

      const addToSetFields = {};
      const cats = normalizeStringArray((row["categories"] || row["category"] || "").split(/[\/,]/));
      const langs = normalizeStringArray((row["languages"] || row["language"] || "").split(/[\/,]/));
      const regs = normalizeStringArray((row["regions"] || row["region"] || "").split(/[\/,]/));
      const tiers = normalizeTiersArray((row["tiers"] || row["tier"] || "").toLowerCase().split(/[\/,]/));

      if (cats.length) addToSetFields.categories = { $each: cats };
      if (langs.length) addToSetFields.languages = { $each: langs };
      if (regs.length) addToSetFields.regions = { $each: regs };
      if (tiers.length) addToSetFields.tiers = { $each: tiers };

      const updateOp = { $set: setFields };
      if (Object.keys(addToSetFields).length) {
        updateOp.$addToSet = addToSetFields;
      }

      const result = await Creator.updateMany(query, updateOp);
      if (result.matchedCount > 0) {
        updated += result.matchedCount;
      }
    }

    return res.json({ message: "Updated creator names.", matchedAndUpdated: updated });
  } catch (err) {
    console.error("CSV import error:", err);
    return res.status(500).json({ error: err.message || "CSV import failed." });
  }
});


export default router;