// Admin-side read cache, the mirror of ./public-cache.ts.
//
// Every admin nav used to re-run live Supabase queries: /admin, /admin/students
// and /admin/hours each called listStudents() from scratch, and /admin/hours
// followed it with a full hours fetch for the whole roster. These entries hold
// those reads for a few seconds and are busted by tag the moment an admin
// action writes, so a mutation is still visible immediately — the window only
// covers repeat reads inside one burst of navigation.

import { revalidateTag, unstable_cache } from "next/cache";
import { db } from "@/lib/data";
import { isAdminEmail } from "@/lib/students";
import type { HoursEntry, StudentSummary } from "@/lib/types";

export const ADMIN_ROSTER_TAG = "admin-roster";
export const ADMIN_TRIAGE_TAG = "admin-triage";
export const ADMIN_AUDIT_TAG = "admin-audit";

// Short on purpose. This is a staleness budget for back-to-back page loads,
// not a CDN TTL — anything an admin actually changes busts its tag directly.
const ADMIN_CACHE_SECONDS = 15;

export const getCachedRoster = unstable_cache(
  async () => db.listStudents(),
  ["admin-roster-v1"],
  { tags: [ADMIN_ROSTER_TAG], revalidate: ADMIN_CACHE_SECONDS },
);

/**
 * The /admin/hours page in one cached call: the roster minus super-admins,
 * plus every hours entry for exactly those people.
 *
 * `hours` comes back as entry tuples rather than the Map db.getHoursForEmails()
 * returns — the cache round-trips its value through serialization, and a Map
 * does not survive that. Callers rebuild it with `new Map(hours)`.
 */
export const getCachedRosterHours = unstable_cache(
  async (): Promise<{
    roster: StudentSummary[];
    hours: [string, { entries: HoursEntry[]; total: number }][];
  }> => {
    const roster = (await db.listStudents()).filter(({ email }) => !isAdminEmail(email));
    const hours = await db.getHoursForEmails(roster.map(({ email }) => email));
    return { roster, hours: [...hours] };
  },
  ["admin-roster-hours-v1"],
  { tags: [ADMIN_ROSTER_TAG], revalidate: ADMIN_CACHE_SECONDS },
);

export const getCachedTriageCards = unstable_cache(
  async () => db.listTriageCards(),
  ["admin-triage-cards-v1"],
  { tags: [ADMIN_TRIAGE_TAG], revalidate: ADMIN_CACHE_SECONDS },
);

/** `limit` is part of the cache key automatically — the dashboard's 8-row peek
 *  and the full audit page do not share an entry. */
export const getCachedAudit = unstable_cache(
  async (limit: number) => db.listAudit(limit),
  ["admin-audit-v1"],
  { tags: [ADMIN_AUDIT_TAG], revalidate: ADMIN_CACHE_SECONDS },
);

// `{ expire: 0 }` (not the "max" stale-while-revalidate profile) for the same
// reason public-cache.ts uses it: an admin who just edited hours must see the
// new number on the next render, not the old one with a refresh behind it.
export function revalidateAdminRoster() {
  revalidateTag(ADMIN_ROSTER_TAG, { expire: 0 });
}

export function revalidateAdminTriage() {
  revalidateTag(ADMIN_TRIAGE_TAG, { expire: 0 });
}

export function revalidateAdminAudit() {
  revalidateTag(ADMIN_AUDIT_TAG, { expire: 0 });
}

/** Companion to admin/actions.ts's revalidateAdmin(), which blanket-refreshes
 *  every admin path — the tag equivalent of the same sweep. */
export function revalidateAdminReads() {
  revalidateAdminRoster();
  revalidateAdminTriage();
  revalidateAdminAudit();
}
