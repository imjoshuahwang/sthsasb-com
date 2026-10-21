import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AccountStatus, EventPlan, Opportunity, OpportunitySeries, OpportunityStatus, OpportunityWithCounts, ResolvedSignup, ShiftTemplate, TriageCard, TriageDecision, TriageHistoryEntry } from "../../types";
import { schoolTimeOf } from "../../opportunities";
import { countsFor, slotSignups, triageKindFromCardId, type TriageRevertData } from "../core";
import { OpportunityRow, OpportunityEventRow, OpportunitySeriesRow, SignupRow, HoursRequestRow, num, oppFromRow, eventFromRow, seriesFromRow, signupFromRow, hoursRequestFromRow } from "./rows";
import { supabaseDb } from "../supabase";

let cached: SupabaseClient | null = null;

/** Test seam: inject an in-memory fake client (or null to reset). */
export function setClientForTests(fake: SupabaseClient | null): void {
  cached = fake;
}

export function client(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "DATA_BACKEND=supabase but NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY " +
      "are not set. Fill them in .env.local (see docs/data-backend.md).",
    );
  }
  cached = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cached;
}

/**
 * Migration 0016 added accounts.status. A Vercel deploy can become live
 * before the separately managed Supabase migration does, so reads that only
 * use status for roster decoration must understand the older schema. Keep the
 * check narrow: every other database error still fails loudly.
 */
export function isMissingAccountsStatusColumn(error: { code?: string; message: string }): boolean {
  const message = error.message.toLowerCase();
  return (
    (error.code === "42703" || error.code === "PGRST204") &&
    message.includes("accounts") &&
    message.includes("status")
  );
}

export async function loadAccountStatusRows(
  sb: SupabaseClient,
): Promise<{ email: string; status?: AccountStatus | null }[]> {
  try {
    return await fetchAllRows<{ email: string; status: AccountStatus | null }>(
      "accounts list failed",
      (from, to) => sb.from("accounts").select("email, status").order("email", { ascending: true }).range(from, to),
    );
  } catch (e) {
    const cause = (e as { cause?: { code?: string; message: string } }).cause;
    if (!cause || !isMissingAccountsStatusColumn(cause)) throw e;
  }

  // Pre-0016 accounts had no lifecycle state, which is equivalent to all
  // accounts being active. Retry with only the legacy column so public and
  // admin pages stay available while the migration is being rolled out.
  return fetchAllRows<{ email: string }>(
    "accounts list failed",
    (from, to) => sb.from("accounts").select("email").order("email", { ascending: true }).range(from, to),
  );
}

/**
 * Starts the supporting triage reads alongside the core opportunity/signup
 * source pair. None of these reads depends on another, so starting them before
 * awaiting the source pair removes a database round-trip layer from a cold
 * triage load without sharing data between requests or relaxing any
 * admin-only read.
 */
export function startTriageIndependentReads(sb: SupabaseClient) {
  return {
    clubs: supabaseDb.listClubForms(),
    leaderboard: supabaseDb.leaderboard(),
    decided: sb.from("triage_decisions").select("card_id"),
    snoozed: sb.from("triage_snoozes").select("card_id, until").gt("until", new Date().toISOString()),
    pendingRequests: supabaseDb.listHoursRequests({ status: "pending" }),
  };
}


// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

export async function logAudit(
  sb: SupabaseClient, actor: string, action: string, entity: string, entityId: string, detail: string,
): Promise<void> {
  const { error } = await sb.from("audit_log").insert({ actor, action, entity, entity_id: entityId, detail });
  if (error) throw new Error(`audit_log insert failed: ${error.message}`);
}

// ---------------------------------------------------------------------------
// Triage decision history — mirrors the shape in mock.ts exactly (see the
// comment on TriageRevertData there for why this isn't "the opposite of the
// decision" but an explicit snapshot of what to restore).
// ---------------------------------------------------------------------------

export interface TriageHistoryRow {
  id: string; session_id: string; card_id: string; kind: TriageCard["kind"]; decision: TriageDecision;
  summary: string; actor: string; at: string; reverted_at: string | null; reverted_by: string | null;
  revert_data: TriageRevertData;
}

export function triageHistoryEntryFromRow(r: TriageHistoryRow): TriageHistoryEntry {
  return {
    id: r.id, sessionId: r.session_id, cardId: r.card_id, kind: r.kind, decision: r.decision,
    summary: r.summary, actor: r.actor, at: r.at, revertedAt: r.reverted_at, revertedBy: r.reverted_by,
  };
}

export async function insertTriageHistory(
  sb: SupabaseClient, sessionId: string, cardId: string, decision: TriageDecision,
  summary: string, actor: string, revert: TriageRevertData,
): Promise<string> {
  const { data, error } = await sb.from("triage_history").insert({
    session_id: sessionId, card_id: cardId, kind: triageKindFromCardId(cardId), decision,
    summary, actor, revert_data: revert,
  }).select("id").single();
  if (error) throw new Error(`triage_history insert failed: ${error.message}`);
  return (data as { id: string }).id;
}

/** The inverse of exactly what resolveTriageCard did for this one row —
 *  restoring the pre-decision state, not just flipping the decision. Refuses
 *  rather than guesses when the underlying record has moved on since, so
 *  undo can never silently stomp a newer, unrelated change. */
export async function revertOneTriageEntry(
  sb: SupabaseClient, row: TriageHistoryRow, actor: string,
): Promise<{ ok: boolean; message: string }> {
  if (row.reverted_at) return { ok: false, message: "Already undone." };
  const r = row.revert_data;

  if (r.kind === "attendance") {
    const { data, error } = await sb.from("signups").select("student_name, attended").eq("id", r.signupId).maybeSingle();
    if (error) throw new Error(`signups select failed: ${error.message}`);
    if (!data) return { ok: false, message: "That signup no longer exists." };
    const su = data as { student_name: string; attended: boolean | null };
    if (su.attended !== (row.decision === "yes")) {
      return { ok: false, message: "Attendance has changed since — undo it by hand instead." };
    }
    const { error: updateError } = await sb.from("signups").update({ attended: null }).eq("id", r.signupId);
    if (updateError) throw new Error(`signups update failed: ${updateError.message}`);
    const { error: deleteError } = await sb.from("hours_entries").delete().eq("signup_id", r.signupId);
    if (deleteError) throw new Error(`hours_entries delete failed: ${deleteError.message}`);
    await logAudit(sb, actor, "triage.undo", "signup", r.signupId, `Undid attendance decision for ${su.student_name}`);
  } else if (r.kind === "hours_request") {
    const { data, error } = await sb.from("hours_requests").select("*").eq("id", r.requestId).maybeSingle();
    if (error) throw new Error(`hours_requests select failed: ${error.message}`);
    if (!data) return { ok: false, message: "That request no longer exists." };
    const req = hoursRequestFromRow(data as HoursRequestRow);
    const decidedStatus = row.decision === "yes" ? "approved" : "denied";
    if (req.status !== decidedStatus) {
      return { ok: false, message: "That request has changed since — undo it by hand instead." };
    }
    const { error: updateError } = await sb.from("hours_requests")
      .update({ status: "pending", resolved_at: null, resolved_by: null }).eq("id", r.requestId);
    if (updateError) throw new Error(`hours_requests update failed: ${updateError.message}`);
    if (r.awardedHoursEntryId) {
      const { error: deleteError } = await sb.from("hours_entries").delete().eq("id", r.awardedHoursEntryId);
      if (deleteError) throw new Error(`hours_entries delete failed: ${deleteError.message}`);
    }
    await logAudit(sb, actor, "triage.undo", "hours_request", r.requestId,
      `Undid ${decidedStatus} decision for ${req.studentName}'s ${req.hours}h request`);
  } else if (r.kind === "staffing") {
    const { data, error } = await sb.from("triage_decisions").select("card_id").eq("card_id", r.cardId).maybeSingle();
    if (error) throw new Error(`triage_decisions select failed: ${error.message}`);
    if (!data) return { ok: false, message: "Already back in the queue." };
    const { error: deleteError } = await sb.from("triage_decisions").delete().eq("card_id", r.cardId);
    if (deleteError) throw new Error(`triage_decisions delete failed: ${deleteError.message}`);
    await logAudit(sb, actor, "triage.undo", "triage_card", r.cardId, "Undid staffing decision — back in the queue");
  } else if (r.kind === "clubs_batch") {
    const decidedStatus = row.decision === "yes" ? "approved" : "deferred";
    const { data, error } = await sb.from("club_submissions")
      .update({ review_status: "pending", reviewed_by: null, reviewed_at: null })
      .in("id", r.clubIds).eq("review_status", decidedStatus)
      .select("id");
    if (error) throw new Error(`club_submissions revert failed: ${error.message}`);
    const reverted = (data ?? []).length;
    if (reverted === 0) return { ok: false, message: "Those club files have all changed since — nothing to undo." };
    await logAudit(sb, actor, "triage.undo", "club", "batch", `Undid batch club decision — ${reverted} file(s) back to pending`);
  } else {
    const { data, error } = await sb.from("triage_snoozes").select("card_id").eq("card_id", r.cardId).maybeSingle();
    if (error) throw new Error(`triage_snoozes select failed: ${error.message}`);
    if (!data) return { ok: false, message: "Already back in the queue." };
    const { error: deleteError } = await sb.from("triage_snoozes").delete().eq("card_id", r.cardId);
    if (deleteError) throw new Error(`triage_snoozes delete failed: ${deleteError.message}`);
    await logAudit(sb, actor, "triage.undo", "triage_card", r.cardId, "Undid snooze — back in the queue");
  }

  const { error: markError } = await sb.from("triage_history")
    .update({ reverted_at: new Date().toISOString(), reverted_by: actor }).eq("id", row.id);
  if (markError) throw new Error(`triage_history update failed: ${markError.message}`);
  return { ok: true, message: "Undone." };
}

/** Active signups ordered by created_at: the first `capacity` are confirmed,
 * the rest are waitlist (see core slotSignups). */
export function resolveRows(rows: SignupRow[], capacity: number): ResolvedSignup[] {
  return slotSignups(rows.map(signupFromRow), capacity);
}

export async function fetchOpportunityRow(sb: SupabaseClient, id: string): Promise<OpportunityRow | null> {
  const { data, error } = await sb.from("opportunities").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`opportunities select failed: ${error.message}`);
  return data as OpportunityRow | null;
}

export async function fetchActiveSignupRows(sb: SupabaseClient, opportunityIds?: string[]): Promise<SignupRow[]> {
  if (opportunityIds?.length === 0) return [];
  return fetchAllRows<SignupRow>("signups select failed", (from, to) => {
    let query = sb.from("signups").select("*").eq("state", "active");
    if (opportunityIds) query = query.in("opportunity_id", opportunityIds);
    return query.order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, to);
  });
}

export async function resolveForOpportunity(sb: SupabaseClient, opportunityId: string): Promise<ResolvedSignup[]> {
  const [oppRow, rows] = await Promise.all([
    fetchOpportunityRow(sb, opportunityId),
    fetchActiveSignupRows(sb, [opportunityId]),
  ]);
  return resolveRows(rows, oppRow?.capacity ?? 0);
}

export async function withCounts(sb: SupabaseClient, o: Opportunity): Promise<OpportunityWithCounts> {
  const { count, error } = await sb
    .from("signups").select("id", { count: "exact", head: true })
    .eq("opportunity_id", o.id).eq("state", "active");
  if (error) throw new Error(`signups count failed: ${error.message}`);
  return countsFor(o, count ?? 0);
}

// --- Parent events, series, and recurrence ---------------------------------

/** What a student is allowed to see on the board — the same filter
 *  listOpportunities applies when `includeHidden` is false. */
export const VISIBLE_SHIFT_STATUSES: OpportunityStatus[] = ["open", "closed"];

/** One `in (...)` query for the active-signup counts of ANY number of
 *  opportunities. Every plan read goes through this rather than a per-shift
 *  `count: exact` head request — a 40-date series would otherwise be 40 round
 *  trips just to render "spots left". */
export async function bulkActiveCounts(sb: SupabaseClient, ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (ids.length === 0) return counts;
  // Counted in Postgres (migration 0027): one row per opportunity instead of
  // one row per active signup.
  for (const part of chunk(ids, 200)) {
    const rows = await fetchAllRows<{ opportunity_id: string; active_count: number | string }>(
      "signups count failed",
      (from, to) => sb.rpc("active_signup_counts", { p_ids: part }).range(from, to),
    );
    for (const r of rows) counts.set(r.opportunity_id, Number(r.active_count));
  }
  return counts;
}

export const attachCounts = countsFor;

/** The `opportunities` insert payload for one dated shift of a template. The
 *  single place shift columns are named, so createEventPlan, copyEvent and a
 *  series schedule change cannot drift apart. */
export function shiftInsert(input: {
  eventId: string; seriesId: string | null; template: ShiftTemplate;
  startsAt: string; endsAt: string; status: OpportunityStatus;
  publishAt: string | null; imageUrl: string | null; color: string; category: string;
  createdBy: string;
}): Record<string, unknown> {
  return {
    event_id: input.eventId,
    series_id: input.seriesId,
    title: input.template.title,
    description: input.template.description,
    location: input.template.location,
    category: input.category,
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    capacity: input.template.capacity,
    hours_value: input.template.hoursValue,
    bonus_hours: input.template.bonusHours,
    color: input.color,
    image_url: input.imageUrl,
    status: input.status,
    publish_at: input.publishAt,
    created_by: input.createdBy,
  };
}

/** The template a stored shift row represents, recovered from its columns.
 *  Used by copyEvent and by the scoped series edits, which both need to
 *  re-stamp an existing occurrence onto a different date. */
export function templateOfRow(r: OpportunityRow): ShiftTemplate {
  return {
    title: r.title, description: r.description, location: r.location,
    startTime: schoolTimeOf(r.starts_at),
    durationMinutes: Math.max(
      1, Math.round((new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime()) / 60_000),
    ),
    capacity: r.capacity,
    hoursValue: num(r.hours_value),
    bonusHours: r.bonus_hours == null ? 0 : num(r.bonus_hours),
  };
}

/**
 * Every requested event with its series and its dated shifts, in a FIXED four
 * queries no matter how many events, series or shifts come back: events,
 * then series and shifts in parallel, then one bulk signup count. Nothing in
 * here loops over a round trip.
 *
 * `eventIds` omitted means "every event". `includeHidden` false hides
 * draft/scheduled/archived shifts and then omits any event left with none,
 * matching listOpportunities' visibility rule.
 */
export async function loadPlans(
  sb: SupabaseClient, opts: { eventIds?: string[]; includeHidden?: boolean },
): Promise<EventPlan[]> {
  let eventQuery = sb.from("opportunity_events").select("*");
  if (opts.eventIds) {
    if (opts.eventIds.length === 0) return [];
    eventQuery = eventQuery.in("id", opts.eventIds);
  }
  const { data: eventData, error: eventErr } = await eventQuery
    .order("created_at", { ascending: false });
  if (eventErr) throw new Error(`opportunity_events select failed: ${eventErr.message}`);
  const eventRows = (eventData ?? []) as OpportunityEventRow[];
  if (eventRows.length === 0) return [];
  const ids = eventRows.map((e) => e.id);

  let shiftQuery = sb.from("opportunities").select("*").in("event_id", ids);
  if (!opts.includeHidden) shiftQuery = shiftQuery.in("status", VISIBLE_SHIFT_STATUSES);
  const [seriesRes, shiftRes] = await Promise.all([
    sb.from("opportunity_series").select("*").in("event_id", ids)
      .order("created_at", { ascending: true }),
    shiftQuery.order("starts_at", { ascending: true }),
  ]);
  if (seriesRes.error) throw new Error(`opportunity_series select failed: ${seriesRes.error.message}`);
  if (shiftRes.error) throw new Error(`opportunities select failed: ${shiftRes.error.message}`);

  const shiftRows = (shiftRes.data ?? []) as OpportunityRow[];
  const counts = await bulkActiveCounts(sb, shiftRows.map((r) => r.id));

  const seriesByEvent = new Map<string, OpportunitySeries[]>();
  for (const r of (seriesRes.data ?? []) as OpportunitySeriesRow[]) {
    const list = seriesByEvent.get(r.event_id) ?? [];
    list.push(seriesFromRow(r));
    seriesByEvent.set(r.event_id, list);
  }
  const shiftsByEvent = new Map<string, OpportunityWithCounts[]>();
  for (const r of shiftRows) {
    const opp = oppFromRow(r);
    const list = shiftsByEvent.get(opp.eventId) ?? [];
    list.push(attachCounts(opp, counts.get(opp.id) ?? 0));
    shiftsByEvent.set(opp.eventId, list);
  }

  const plans: EventPlan[] = [];
  for (const row of eventRows) {
    const shifts = shiftsByEvent.get(row.id) ?? [];
    // An event whose shifts are all hidden is not an event a student has any
    // way to act on, so it is omitted rather than rendered empty.
    if (!opts.includeHidden && shifts.length === 0) continue;
    plans.push({ event: eventFromRow(row), series: seriesByEvent.get(row.id) ?? [], shifts });
  }
  return plans;
}

/** Directory sync run right after the primary write. A failed upsert is
 *  surfaced (not swallowed) so a missing roster row is never silent. */
export async function touchStudent(sb: SupabaseClient, email: string, name: string): Promise<void> {
  const { error } = await sb.from("students").upsert({ email: email.trim().toLowerCase(), name }, { onConflict: "email" });
  if (error) throw new Error(`students upsert failed: ${error.message}`);
}

/** Splits an array into fixed-size slices, preserving order. Used to turn a
 *  big bulk write (e.g. importRoster's 1000+ rows) into a handful of batched
 *  upserts instead of one round trip per row. */
export function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));
  return batches;
}

// PostgREST truncates collection responses at supabase/config.toml's
// max_rows (1,000 here). The imported roster already contains more than
// 1,000 historical-hours rows, so every read that promises a complete set
// must page explicitly rather than silently accepting the first response.
export const SUPABASE_PAGE_SIZE = 1000;

export type PageResult<T> = PromiseLike<{
  data: T[] | null;
  error: { message: string; code?: string } | null;
}>;

export async function fetchAllRows<T>(
  errorPrefix: string,
  fetchPage: (from: number, to: number) => PageResult<T>,
): Promise<T[]> {
  const rows: T[] = [];
  while (true) {
    const { data, error } = await fetchPage(rows.length, rows.length + SUPABASE_PAGE_SIZE - 1);
    if (error) throw new Error(`${errorPrefix}: ${error.message}`, { cause: error });
    const page = data ?? [];
    rows.push(...page);
    if (page.length < SUPABASE_PAGE_SIZE) return rows;
  }
}

