import { revalidateTag, unstable_cache } from "next/cache";
import { db } from "@/lib/data";

export const PUBLIC_OPPORTUNITIES_TAG = "public-opportunities";
export const PUBLIC_LEADERBOARD_TAG = "public-leaderboard";
const PUBLIC_CACHE_SECONDS = 10;

export const getCachedPublicOpportunities = unstable_cache(
  async () => db.listOpportunities(),
  ["public-opportunities-v1"],
  { tags: [PUBLIC_OPPORTUNITIES_TAG], revalidate: PUBLIC_CACHE_SECONDS },
);

export const getCachedPublicLeaderboard = unstable_cache(
  async () => db.leaderboard(),
  ["public-leaderboard-v1"],
  { tags: [PUBLIC_LEADERBOARD_TAG], revalidate: PUBLIC_CACHE_SECONDS },
);

export function revalidatePublicOpportunities() {
  revalidateTag(PUBLIC_OPPORTUNITIES_TAG, { expire: 0 });
}

export function revalidatePublicLeaderboard() {
  revalidateTag(PUBLIC_LEADERBOARD_TAG, { expire: 0 });
}

export function revalidatePublicBoards() {
  revalidatePublicOpportunities();
  revalidatePublicLeaderboard();
}
