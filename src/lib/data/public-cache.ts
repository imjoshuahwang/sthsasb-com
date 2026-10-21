import { revalidateTag, unstable_cache } from "next/cache";
import { db } from "@/lib/data";
import type { OpportunityWithCounts } from "@/lib/types";

export const PUBLIC_OPPORTUNITIES_TAG = "public-opportunities";
export const PUBLIC_LEADERBOARD_TAG = "public-leaderboard";
export const PUBLIC_CLUBS_TAG = "public-clubs";
export const PUBLIC_ANNOUNCEMENTS_TAG = "public-announcements";
const PUBLIC_CACHE_SECONDS = 10;

export const getCachedPublicOpportunities = unstable_cache(
  async () => db.listOpportunities(),
  ["public-opportunities-v1"],
  { tags: [PUBLIC_OPPORTUNITIES_TAG], revalidate: PUBLIC_CACHE_SECONDS },
);

/** The board a signed-out student sees: the shifts, plus the display name of
 *  any parent event contributing more than one of them. */
export interface PublicBoard {
  opportunities: OpportunityWithCounts[];
  /** eventId -> event name, ONLY for events with 2+ shifts on the board.
   *  A single-shift event needs no grouping header, so it is not looked up. */
  eventNames: Record<string, string>;
}

/**
 * Both halves of the board behind ONE cache entry, deliberately.
 *
 * The names used to be fetched outside the cache, per request, with a
 * `db.listEventPlans()` that pulled every event, every series, every shift and
 * a bulk signup count in order to read a handful of strings. It was guarded by
 * "only when some event has 2+ shifts on the board" — which reads like a rare
 * case and is actually the normal one the moment anybody schedules a repeating
 * event, i.e. the entire point of this feature. So the board had a 10-second
 * cache sitting next to an uncached four-query read on the same page, and 200
 * students meant 800 queries the cache was supposed to prevent.
 *
 * Caching the two together rather than separately is what keeps this honest:
 * they are derived from the same snapshot, expire on the same tick, and are
 * invalidated by the same tag, so the names can never describe a set of shifts
 * the page is not showing. Two independent caches could skew by a revalidation
 * and render a grouping header for an event that had just been deleted.
 */
export const getCachedPublicBoard = unstable_cache(
  async (): Promise<PublicBoard> => {
    const opportunities = await db.listOpportunities();

    const shiftsPerEvent = new Map<string, number>();
    for (const o of opportunities) {
      shiftsPerEvent.set(o.eventId, (shiftsPerEvent.get(o.eventId) ?? 0) + 1);
    }
    const multiShift = [...shiftsPerEvent].filter(([, n]) => n > 1).map(([id]) => id);

    // Still no query at all in the common single-shift case — every legacy
    // event is one — but now the expensive case is one narrow read, cached,
    // instead of four wide ones per request.
    const events = multiShift.length > 0 ? await db.getEventsByIds(multiShift) : [];
    return {
      opportunities,
      eventNames: Object.fromEntries(events.map((e) => [e.id, e.name])),
    };
  },
  ["public-board-v1"],
  { tags: [PUBLIC_OPPORTUNITIES_TAG], revalidate: PUBLIC_CACHE_SECONDS },
);

export const getCachedPublicLeaderboard = unstable_cache(
  async () => db.leaderboard(),
  ["public-leaderboard-v1"],
  { tags: [PUBLIC_LEADERBOARD_TAG], revalidate: PUBLIC_CACHE_SECONDS },
);

export const getCachedPublicClubs = unstable_cache(
  async () => db.listClubsPublic(),
  ["public-clubs-v1"],
  { tags: [PUBLIC_CLUBS_TAG], revalidate: PUBLIC_CACHE_SECONDS },
);

/** The shared half of /o/[id]: the shift, its visible siblings and their
 *  counts. Identical for every viewer, so a class period opening the same
 *  link costs one 3-query read per 10s instead of one per student. The
 *  viewer's own signup is still read fresh, outside the cache. Keyed by id
 *  (unstable_cache folds the argument into the key) and invalidated by the
 *  same tag every signup/cancel/admin opportunity write already fires. */
export const getCachedPublicOpportunityDetail = unstable_cache(
  async (opportunityId: string) => db.getPublicOpportunityDetail(opportunityId),
  ["public-opportunity-detail-v1"],
  { tags: [PUBLIC_OPPORTUNITIES_TAG], revalidate: PUBLIC_CACHE_SECONDS },
);

/** Active announcements are the same for every student on "/". The Pacific
 *  date cut-off moves at most once a day, well inside the 10s window. */
export const getCachedActiveAnnouncements = unstable_cache(
  async () => db.listAnnouncements({ activeOnly: true }),
  ["public-announcements-active-v1"],
  { tags: [PUBLIC_ANNOUNCEMENTS_TAG], revalidate: PUBLIC_CACHE_SECONDS },
);

export function revalidatePublicAnnouncements() {
  revalidateTag(PUBLIC_ANNOUNCEMENTS_TAG, { expire: 0 });
}

export function revalidatePublicOpportunities() {
  revalidateTag(PUBLIC_OPPORTUNITIES_TAG, { expire: 0 });
}

export function revalidatePublicLeaderboard() {
  revalidateTag(PUBLIC_LEADERBOARD_TAG, { expire: 0 });
}

export function revalidatePublicClubs() {
  revalidateTag(PUBLIC_CLUBS_TAG, { expire: 0 });
}

/** Stale-while-revalidate flavour for signup writes: the next reader gets the
 *  cached board instantly while a fresh one is built in the background, so a
 *  class period signing up at once never stampedes the database. */
export function revalidatePublicBoardsSwr() {
  revalidateTag(PUBLIC_OPPORTUNITIES_TAG, "max");
  revalidateTag(PUBLIC_LEADERBOARD_TAG, "max");
}

export function revalidatePublicBoards() {
  revalidatePublicOpportunities();
  revalidatePublicLeaderboard();
}
