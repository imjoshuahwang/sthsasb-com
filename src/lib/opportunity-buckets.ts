// What the board shows by default, and what gets folded away.
//
// The active feed is deliberately narrow: upcoming, open, still has a spot,
// and happening inside the next week. Everything else is real but not
// actionable right now, so it lives behind one disclosure instead of padding
// the feed.

import type { OpportunityWithCounts } from "./types";

export const ACTIVE_WINDOW_DAYS = 7;

export interface OpportunityBuckets {
  /** Next 7 days, open, at least one spot left. */
  active: OpportunityWithCounts[];
  /** Next 7 days, open, but every spot taken — waitlist only. */
  full: OpportunityWithCounts[];
  /** Next 7 days, but signups are closed (not a capacity thing). */
  closed: OpportunityWithCounts[];
  /** Upcoming, but further out than the active window. */
  later: OpportunityWithCounts[];
  /** Already over. */
  past: OpportunityWithCounts[];
}

export function bucketOpportunities(
  opportunities: OpportunityWithCounts[],
  now: number,
): OpportunityBuckets {
  const horizon = now + ACTIVE_WINDOW_DAYS * 86_400_000;
  const buckets: OpportunityBuckets = { active: [], full: [], closed: [], later: [], past: [] };

  for (const o of opportunities) {
    // draft/scheduled/archived rows aren't published to students yet — never
    // bucket them, so nothing downstream can link to a page that 404s them.
    if (o.status !== "open" && o.status !== "closed") continue;

    if (new Date(o.endsAt).getTime() < now) {
      buckets.past.push(o);
    } else if (new Date(o.startsAt).getTime() > horizon) {
      buckets.later.push(o);
    } else if (o.status === "closed") {
      buckets.closed.push(o);
    } else if (o.spotsLeft > 0) {
      buckets.active.push(o);
    } else {
      buckets.full.push(o);
    }
  }

  const byStart = (a: OpportunityWithCounts, b: OpportunityWithCounts) =>
    a.startsAt.localeCompare(b.startsAt);
  buckets.active.sort(byStart);
  buckets.full.sort(byStart);
  buckets.closed.sort(byStart);
  buckets.later.sort(byStart);
  buckets.past.sort((a, b) => b.startsAt.localeCompare(a.startsAt)); // newest first
  return buckets;
}

/** Tab strip: "All" plus every category actually present, in board order. */
export function categoriesOf(opportunities: OpportunityWithCounts[]): string[] {
  const seen: string[] = [];
  for (const o of opportunities) {
    const c = o.category?.trim();
    if (c && !seen.includes(c)) seen.push(c);
  }
  return seen.sort((a, b) => a.localeCompare(b));
}
