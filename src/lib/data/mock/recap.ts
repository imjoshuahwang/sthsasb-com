import type { DataAPI } from "../api";
import { buildRecap, shouldAdvance, type RecapInput } from "../core";
import { store, type Store } from "./store";

const norm = (e: string) => e.trim().toLowerCase();

function gather(s: Store, email: string, since: string): RecapInput {
  const now = new Date().toISOString();
  return {
    hoursAdded: s.hours.filter((h) => h.studentEmail === email && !h.voidedAt && !h.requestId && h.createdAt > since).map((h) => h.hours),
    notifications: s.notifications.filter((n) => n.studentEmail === email && n.createdAt > since),
    removedByStaff: s.signups.filter((x) => x.studentEmail === email && x.state === "removed_admin" && (x.cancelledAt ?? "") > since).length,
    newEvents: new Set(s.opportunities
      .filter((o) => o.status === "open" && !o.archivedAt && (o.publishAt ?? o.createdAt) > since && (o.publishAt ?? o.createdAt) <= now)
      .map((o) => o.eventId)).size,
  };
}

export const recapDb: Pick<DataAPI, "recapSince" | "markSeen"> = {
  async recapSince(studentEmail) {
    const s = store();
    const email = norm(studentEmail);
    const since = s.roster.get(email)?.lastSeenAt ?? null;
    return since ? buildRecap(since, gather(s, email, since)) : { since: null, lines: [] };
  },
  async markSeen(studentEmail, opts = {}) {
    const s = store();
    const email = norm(studentEmail);
    const rec = s.roster.get(email);
    if (!rec) return false;
    const now = opts.now ?? new Date().toISOString();
    const stamp = rec.lastSeenAt ?? null;
    const unseen = stamp !== null && buildRecap(stamp, gather(s, email, stamp)).lines.length > 0;
    if (!shouldAdvance(stamp, now, !!opts.dismiss, unseen)) return false;
    rec.lastSeenAt = now;
    return true;
  },
};
