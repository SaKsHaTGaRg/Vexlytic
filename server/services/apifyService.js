import { ApifyClient } from "apify-client";

const apifyClient = new ApifyClient({
  token: process.env.APIFY_API_TOKEN,
});

export function normalizeProfileInput(input) {
  const trimmed = String(input || "").trim();
  if (!trimmed) {
    throw new Error("Please provide an Instagram profile URL or username.");
  }

  // Reject post/reel/explore URLs
  if (/instagram\.com\/(p|reel|reels|explore|stories|accounts)\//i.test(trimmed)) {
    throw new Error(
      "Please provide a profile URL (e.g. https://www.instagram.com/username/), not a post or reel."
    );
  }

  const withoutAt = trimmed.replace(/^@/, "");
  const match = withoutAt.match(
    /(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]+)\/?/i
  );
  const username = (match ? match[1] : withoutAt).toLowerCase();

  if (!/^[a-z0-9._]{1,30}$/.test(username)) {
    throw new Error("Invalid Instagram username or profile URL.");
  }

  return {
    username,
    profileUrl: `https://www.instagram.com/${username}/`,
  };
}

export async function fetchInstagramProfile(profileUrl, username) {
  const cleanHandle = String(username || "")
    .replace(/^@/, "")
    .trim()
    .toLowerCase();

  const run = await apifyClient
    .actor("apify/instagram-profile-scraper")
    .call({
      usernames: [cleanHandle],
      resultsLimit: 1,
    });

  const { items } = await apifyClient
    .dataset(run.defaultDatasetId)
    .listItems();

  const item = items?.[0];
  if (!item || item.error) {
    throw new Error(
      item?.errorDescription || "Could not fetch public profile data from Apify."
    );
  }

  return {
    username: String(item.username || cleanHandle).toLowerCase(),
    profileUrl: item.url || item.inputUrl || profileUrl,
    fullName: item.fullName ?? null,
    bio: item.biography ?? null,
    profilePicUrl: item.profilePicUrlHD || item.profilePicUrl || null,
    isPrivate: Boolean(item.private ?? item.isPrivate ?? false),
    followersCount: Number(item.followersCount ?? item.followers ?? 0),
    followingCount:
      item.followsCount !== undefined
        ? Number(item.followsCount)
        : item.followingCount !== undefined
        ? Number(item.followingCount)
        : null,
    postsCount:
      item.postsCount !== undefined ? Number(item.postsCount) : null,
    igCategory: item.categoryName ?? item.businessCategoryName ?? null,
    rawPayload: item,
  };
}