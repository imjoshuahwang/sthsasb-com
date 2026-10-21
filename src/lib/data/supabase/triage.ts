import type { DataAPI } from "../api";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Opportunity, ResolvedSignup, TriageCard } from "../../types";
import { buildHoursRequestCards, buildTriageCards } from "../derive";
import { schoolDateOf, schoolWallClockToInstant } from "../../opportunities";
import { SignupRow, HoursRequestRow, hoursRequestFromRow } from "./rows";
import { client, logAudit, TriageHistoryRow, triageHistoryEntryFromRow, insertTriageHistory, revertOneTriageEntry, resolveRows, fetchOpportunityRow, fetchActiveSignupRows } from "./helpers";
import { db } from "./registry";

/**
 * Starts the supporting triage reads alongside the core opportunity/signup
 * source pair. None of these reads depends on another, so starting them before
 * awaiting the source pair removes a database round-trip layer from a cold
 * triage load without sharing data between requests or relaxing any
 * admin-only read.
 */
export function startTriageIndependentReads(sb: SupabaseClient) {
  return {
    clubs: db().listClubForms(),
    leaderboard: db().leaderboard(),
    decided: sb.from("triage_decisions").select("card_id"),
    snoozed: sb.from("triage_snoozes").select("card_id, until").gt("until", new Date().toISOString()),
    pendingRequests: db().listHoursRequests({ status: "pending" }),
  };
}

// Postgres raises "invalid input syntax for type uuid" for ids like "nope";
// the mock treats them as not-found, so check before querying.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (id: string) => UUID_RE.test(id);

export const triageDb: Pick<
  DataAPI,
  "listTriageCards" | "resolveTriageCard" | "listTriageHistory" | "undoTriageDecision" | "undoTriageFrom"
> = {
  async listTriageCards(): Promise<TriageCard[]> {
    const sb = client();
    // Start every independent supporting read while the opportunity list is
    // loading. Signups wait for those opportunity ids so an empty queue skips
    // the table entirely and a populated queue never over-fetches unrelated
    // rows; the scoped read still paginates past PostgREST's 1,000-row cap.
    const independentReads = startTriageIndependentReads(sb);
    const opportunities = (await db().listOpportunities({ includeHidden: true })) as Opportunity[];
    const signupRows = opportunities.length > 0
      ? await fetchActiveSignupRows(sb, opportunities.map((opportunity) => opportunity.id))
      : [];
    const signupsByOpportunity = new Map<string, ResolvedSignup[]>();
    if (opportunities.length > 0) {
      const grouped = new Map<string, SignupRow[]>();
      for (const r of signupRows) {
        const list = grouped.get(r.opportunity_id) ?? [];
        list.push(r);
        grouped.set(r.opportunity_id, list);
      }
      for (const o of opportunities) {
        signupsByOpportunity.set(o.id, resolveRows(grouped.get(o.id) ?? [], o.capacity));
      }
    }
    // Clubs and standings only decorate the queue; if either read fails the
    // rest of the cards (and the hours-request cards) must still load.
    const [clubsResult, leaderboardResult, decided, snoozed, pendingRequests] = await Promise.all([
      Promise.allSettled([independentReads.clubs]).then(([r]) => r),
      Promise.allSettled([independentReads.leaderboard]).then(([r]) => r),
      independentReads.decided,
      independentReads.snoozed,
      independentReads.pendingRequests,
    ]);
    const clubs = clubsResult.status === "fulfilled" ? clubsResult.value : [];
    const classStandings = leaderboardResult.status === "fulfilled" ? leaderboardResult.value.classStandings : [];
    if (decided.error) throw new Error(`triage_decisions list failed: ${decided.error.message}`);
    if (snoozed.error) throw new Error(`triage_snoozes list failed: ${snoozed.error.message}`);
    const snoozedIds = new Set((snoozed.data ?? []).map((r) => r.card_id as string));
    const cards = buildTriageCards({
      now: Date.now(),
      opportunities,
      signupsByOpportunity,
      clubs,
      decidedCardIds: new Set((decided.data ?? []).map((r) => r.card_id as string)),
      standings: classStandings,
    });
    // Hours requests aren't part of derive.ts's buildTriageCards (that stays
    // opportunity/club shaped) — built here and prepended, since like
    // attendance they directly award hours and should be cleared first.
    const requestCards = buildHoursRequestCards(pendingRequests);
    return [...requestCards, ...cards].filter((c) => !snoozedIds.has(c.id));
  },

  async resolveTriageCard({ cardId, decision, actor, sessionId }) {
    const sb = client();
    const session = sessionId ?? crypto.randomUUID();

    if (decision === "remind_later") {
      const until = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const { error } = await sb.from("triage_snoozes").upsert({ card_id: cardId, until }, { onConflict: "card_id" });
      if (error) throw new Error(`triage_snoozes upsert failed: ${error.message}`);
      await logAudit(sb, actor, "triage.snooze", "triage_card", cardId, `Snoozed until ${until}`);
      const historyId = await insertTriageHistory(
        sb, session, cardId, decision, "Reminding you tomorrow", actor, { kind: "snooze", cardId },
      );
      return { ok: true, message: "Reminding you tomorrow", historyId };
    }
    // A fresh decision on a previously-snoozed card clears the snooze so a
    // stale row doesn't linger (harmless — listTriageCards only reads
    // still-future ones — but needless growth for a card that's resolved).
    const { error: clearError } = await sb.from("triage_snoozes").delete().eq("card_id", cardId);
    if (clearError) throw new Error(`triage_snoozes delete failed: ${clearError.message}`);
    const yes = decision === "yes";

    if (cardId.startsWith("hoursreq:")) {
      const requestId = cardId.slice("hoursreq:".length);
      if (!isUuid(requestId)) return { ok: false, message: "That request is gone." };
      const { data, error } = await sb.from("hours_requests").select("*").eq("id", requestId).maybeSingle();
      if (error) throw new Error(`hours_requests select failed: ${error.message}`);
      if (!data || (data as HoursRequestRow).status !== "pending") {
        return { ok: false, message: "That request is gone." };
      }
      const req = hoursRequestFromRow(data as HoursRequestRow);
      const { awardedHoursEntryId } = await db().resolveHoursRequest({
        requestId, decision: yes ? "approved" : "denied", actor,
      });
      const message = yes
        ? `+${req.hours}h approved for ${req.studentName}` : `Denied request from ${req.studentName}`;
      const historyId = await insertTriageHistory(
        sb, session, cardId, decision, message, actor, { kind: "hours_request", requestId, awardedHoursEntryId },
      );
      return { ok: true, message, historyId };
    }

    if (cardId.startsWith("att:")) {
      const signupId = cardId.slice(4);
      if (!isUuid(signupId)) return { ok: false, message: "That signup is gone." };
      const { data, error } = await sb.from("signups").select("student_name").eq("id", signupId).maybeSingle();
      if (error) throw new Error(`signups select failed: ${error.message}`);
      if (!data) return { ok: false, message: "That signup is gone." };
      await db().setAttendance({ signupId, attended: yes, actor });
      const message = `${(data as { student_name: string }).student_name} ${yes ? "marked present" : "marked absent"}`;
      const historyId = await insertTriageHistory(sb, session, cardId, decision, message, actor, { kind: "attendance", signupId });
      return { ok: true, message, historyId };
    }

    if (cardId.startsWith("staff:")) {
      const oppId = cardId.slice(6);
      if (!isUuid(oppId)) return { ok: false, message: "That event is gone." };
      const row = await fetchOpportunityRow(sb, oppId);
      if (!row) return { ok: false, message: "That event is gone." };
      const { error } = await sb.from("triage_decisions")
        .upsert({ card_id: cardId, decision, actor }, { onConflict: "card_id" });
      if (error) throw new Error(`triage_decisions upsert failed: ${error.message}`);
      await logAudit(sb, actor, yes ? "triage.delegate" : "triage.dismiss", "opportunity", oppId,
        yes ? `Delegated "${row.title}" for staffing` : `Left "${row.title}" unstaffed`);
      const message = yes ? `${row.title} delegated` : `${row.title} left as is`;
      const historyId = await insertTriageHistory(sb, session, cardId, decision, message, actor, { kind: "staffing", cardId });
      return { ok: true, message, historyId };
    }

    if (cardId === "clubs:pending") {
      const { data, error } = await sb.from("club_submissions")
        .update({ review_status: yes ? "approved" : "deferred", reviewed_by: actor, reviewed_at: new Date().toISOString() })
        .eq("review_status", "pending")
        .select("id");
      if (error) throw new Error(`club_submissions review update failed: ${error.message}`);
      const n = (data ?? []).length;
      if (n === 0) return { ok: false, message: "Nothing pending." };
      const clubIds = (data ?? []).map((r) => (r as { id: string }).id);
      await logAudit(sb, actor, yes ? "club.approve" : "club.defer", "club", "batch",
        `${n} club ${n === 1 ? "file" : "files"} ${yes ? "approved" : "deferred"}`);
      const message = `${n} ${yes ? "approved" : "deferred"}`;
      const historyId = await insertTriageHistory(sb, session, cardId, decision, message, actor, { kind: "clubs_batch", clubIds });
      return { ok: true, message, historyId };
    }

    return { ok: false, message: "Unknown card." };
  },

  async listTriageHistory() {
    const sb = client();
    const today = schoolDateOf(new Date());
    // Bound the query to today's school day so the table never grows into an
    // unbounded read; the in-memory filter below stays as the exact check.
    const dayStart = schoolWallClockToInstant(today, "00:00").toISOString();
    const { data, error } = await sb.from("triage_history").select("*")
      .gte("at", dayStart).order("at", { ascending: false });
    if (error) throw new Error(`triage_history list failed: ${error.message}`);
    return (data ?? [])
      .filter((r) => schoolDateOf((r as TriageHistoryRow).at) === today)
      .map((r) => triageHistoryEntryFromRow(r as TriageHistoryRow));
  },

  async undoTriageDecision({ historyId, actor }) {
    if (!isUuid(historyId)) return { ok: false, message: "That decision is gone." };
    const sb = client();
    const { data, error } = await sb.from("triage_history").select("*").eq("id", historyId).maybeSingle();
    if (error) throw new Error(`triage_history select failed: ${error.message}`);
    if (!data) return { ok: false, message: "That decision is gone." };
    return revertOneTriageEntry(sb, data as TriageHistoryRow, actor);
  },

  async undoTriageFrom({ historyId, actor }) {
    if (!isUuid(historyId)) return { ok: false, message: "That decision is gone.", revertedCount: 0 };
    const sb = client();
    const { data: anchorRow, error: anchorError } = await sb.from("triage_history")
      .select("at").eq("id", historyId).maybeSingle();
    if (anchorError) throw new Error(`triage_history select failed: ${anchorError.message}`);
    if (!anchorRow) return { ok: false, message: "That decision is gone.", revertedCount: 0 };
    // Everything at or after the anchor's timestamp, newest first so a later
    // dependent change (rare, but hours entries can chain) unwinds before
    // whatever it depended on.
    const { data, error } = await sb.from("triage_history")
      .select("*").gte("at", (anchorRow as { at: string }).at).is("reverted_at", null)
      .order("at", { ascending: false });
    if (error) throw new Error(`triage_history list failed: ${error.message}`);
    let revertedCount = 0;
    const skipped: string[] = [];
    for (const row of (data ?? []) as TriageHistoryRow[]) {
      const result = await revertOneTriageEntry(sb, row, actor);
      if (result.ok) revertedCount += 1;
      else skipped.push(row.summary);
    }
    if (revertedCount === 0) {
      return { ok: false, message: skipped.length ? `Couldn't undo any of it — ${skipped[0]}` : "Nothing to undo.", revertedCount };
    }
    const message = skipped.length
      ? `Undid ${revertedCount}, skipped ${skipped.length} that changed since (${skipped[0]})`
      : `Undid ${revertedCount} decision${revertedCount === 1 ? "" : "s"}`;
    return { ok: true, message, revertedCount };
  },

};
