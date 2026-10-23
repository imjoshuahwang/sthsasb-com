import type { DataAPI } from "../api";
import { buildRecap, shouldAdvance, type RecapInput } from "../core";
import { client } from "./helpers";
import { notificationsDb } from "./notifications";

const norm = (e: string) => e.trim().toLowerCase();
const fail = (what: string, error: { message: string } | null) => { if (error) throw new Error(`recap ${what} failed: ${error.message}`); };

async function stampOf(email: string): Promise<{ exists: boolean; stamp: string | null }> {
  const { data, error } = await client().from("roster").select("last_seen_at").eq("email", email).maybeSingle();
  fail("stamp read", error);
  return { exists: !!data, stamp: data?.last_seen_at ?? null };
}

async function gather(email: string, since: string): Promise<RecapInput> {
  const sb = client();
  const now = new Date().toISOString();
  const [hours, removed, opps, notes] = await Promise.all([
    sb.from("hours_entries").select("hours").eq("student_email", email).is("voided_at", null).is("request_id", null).gt("created_at", since),
    sb.from("signups").select("id", { count: "exact", head: true }).eq("student_email", email).eq("state", "removed_admin").gt("cancelled_at", since),
    sb.from("opportunities").select("event_id").eq("status", "open").is("archived_at", null)
      .or(`and(publish_at.gt.${since},publish_at.lte.${now}),and(publish_at.is.null,created_at.gt.${since})`),
    notificationsDb.listNotifications(email),
  ]);
  fail("hours read", hours.error); fail("signups read", removed.error); fail("events read", opps.error);
  return {
    hoursAdded: (hours.data ?? []).map((r) => Number(r.hours)),
    notifications: notes.filter((n) => n.createdAt > since),
    removedByStaff: removed.count ?? 0,
    newEvents: new Set((opps.data ?? []).map((o) => o.event_id)).size,
  };
}

export const recapDb: Pick<DataAPI, "recapSince" | "markSeen"> = {
  async recapSince(studentEmail) {
    const email = norm(studentEmail);
    const { stamp } = await stampOf(email);
    return stamp ? buildRecap(stamp, await gather(email, stamp)) : { since: null, lines: [] };
  },
  async markSeen(studentEmail, opts = {}) {
    const email = norm(studentEmail);
    const { exists, stamp } = await stampOf(email);
    if (!exists) return false;
    const now = opts.now ?? new Date().toISOString();
    const unseen = stamp !== null && buildRecap(stamp, await gather(email, stamp)).lines.length > 0;
    if (!shouldAdvance(stamp, now, !!opts.dismiss, unseen)) return false;
    // Compare-and-set on the stamp we read: a second tab that raced us updates 0 rows and reports false.
    const q = client().from("roster").update({ last_seen_at: now }).eq("email", email);
    const { data, error } = await (stamp === null ? q.is("last_seen_at", null) : q.eq("last_seen_at", stamp)).select("email");
    fail("stamp write", error);
    return (data ?? []).length > 0;
  },
};
