// Supabase-backed DataAPI implementation. Talks to Postgres with the
// service role key (bypasses RLS — see supabase/migrations/0001_init.sql for
// why that's safe: every mutation here writes its own audit_log row, and
// this module is only ever imported server-side).
//
// The Supabase client is created lazily (see client() below) so importing
// this file — which src/lib/data/index.ts always does — never throws when
// DATA_BACKEND=mock and no Supabase env vars are set.
//
// Confirmed-vs-waitlist mirrors mock.ts exactly: never stored, always
// derived from active signups for an opportunity ordered by created_at,
// capped at capacity. See resolveRows() below.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  Account, AccountStatus, Announcement, AsbMessage, AsbTask, AuditEvent, ClubReviewStatus,
  ClubSubmission, EventPlan, HoursEntry, HoursRequest, Leaderboard, MessageChannel, OfficerRole,
  OfficerScope, Opportunity, OpportunityEvent, OpportunitySchedule, OpportunitySeries,
  OpportunityStatus, OpportunityWithCounts, PaperworkItem, PaperworkState, ResolvedSignup, Role,
  SafeClub, SchoolDate, ShiftTemplate, SignupState, StudentMessage, StudentSummary, TaskStage, TriageCard,
  TriageDecision, TriageHistoryEntry,
} from "../types";
import type { DataAPI } from "./index";
import { buildLeaderboard, buildTriageCards, earnedEntries, isEarned } from "./derive";
import { DataRejection } from "./errors";
import {
  daysBetweenSchoolDates, expandSchedule, schoolDateOf, schoolTimeOf, schoolWallClockToInstant,
  shiftDateBy,
} from "../opportunities";
import { toGradeLevel } from "../students";
import { SEED_STAFF, SEED_STUDENTS, SEED_HOURS } from "./seed/roster";
// pacificToday lives in mock.ts (see its doc comment) purely because these
// are the two files this fix was scoped to touch — it has no other
// dependency on the mock backend and mock.ts has no top-level side effects,
// so this import is safe even when DATA_BACKEND=supabase.
import { pacificToday } from "./mock";

/** Raised by a write action when its target row doesn't exist, so callers
 *  can tell "nothing to do" (a real 404) apart from an unstructured 500.
 *  Mirrors the shape of the Gatsby bridge's ActionError (src/app/api/gatsby/
 *  manage/_lib/actions.ts: status + message) without importing it — that
 *  file imports `db` from src/lib/data, so importing back from here would
 *  be a circular, backwards-layering dependency. `status` matches
 *  ActionError.status so a future caller can special-case it the same way;
 *  anything that doesn't know about this class still sees a normal Error
 *  with a clear message. */
export class NotFoundError extends Error {
  status = 404;
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

// ---------------------------------------------------------------------------
// Client (lazy singleton)
// ---------------------------------------------------------------------------

let cached: SupabaseClient | null = null;

function client(): SupabaseClient {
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
  const current = await sb.from("accounts").select("email, status");
  if (!current.error) {
    return (current.data ?? []) as { email: string; status: AccountStatus | null }[];
  }
  if (!isMissingAccountsStatusColumn(current.error)) {
    throw new Error(`accounts list failed: ${current.error.message}`);
  }

  // Pre-0016 accounts had no lifecycle state, which is equivalent to all
  // accounts being active. Retry with only the legacy column so public and
  // admin pages stay available while the migration is being rolled out.
  const legacy = await sb.from("accounts").select("email");
  if (legacy.error) throw new Error(`accounts list failed: ${legacy.error.message}`);
  return (legacy.data ?? []) as { email: string }[];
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
// Row <-> domain type mapping (snake_case DB columns -> camelCase types)
// ---------------------------------------------------------------------------

interface AccountRow {
  email: string; name: string; password_hash: string; role: Role | null;
  session_generation: number | null;
  status: AccountStatus | null; created_at: string; updated_at: string;
}

interface StudentProfileRow {
  email: string; name: string | null; grade_level: number | null; student_id: string | null; asb_period: string | null;
  officer_scope: string | null; officer_role: string | null;
}

function accountFromRow(r: AccountRow): Account {
  return {
    email: r.email, name: r.name, passwordHash: r.password_hash,
    // Rows written before the role column existed read back as null; the
    // live role is re-derived from the email anyway, so "student" is a safe
    // audit-trail placeholder rather than a grant of anything.
    role: r.role ?? "student",
    // Rows written before the column existed read back as null; treat them
    // as generation 1, matching the migration's `default 1` for new rows.
    sessionGeneration: r.session_generation ?? 1,
    status: r.status ?? "active",
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

interface OpportunityRow {
  id: string; title: string; description: string; location: string; category: string | null;
  starts_at: string; ends_at: string; capacity: number; hours_value: string | number;
  color: string; image_url: string | null; status: OpportunityStatus;
  publish_at: string | null; created_by: string; created_at: string;
  // Added by 0013, which deliberately leaves event_id NULLABLE so that
  // migration can be applied in any order relative to this deploy. The NOT NULL
  // constraint arrives separately in 0015, run after the code is live.
  //
  // So null is genuinely reachable here: between 0013 and the deploy, the older
  // code can insert rows without an event_id. The mapper falls back to the row's
  // own id, which is exactly what the backfill assigns anyway (a wrapper event
  // reuses the opportunity's uuid), so such a row still resolves to a real
  // parent event once 0015's adoption pass has run.
  event_id: string | null; series_id: string | null; bonus_hours: string | number | null;
}

interface OpportunityEventRow {
  id: string; name: string; welcome_message: string; category: string | null;
  default_location: string; color: string; created_by: string; created_at: string;
}

interface OpportunitySeriesRow {
  id: string; event_id: string; title: string; description: string; location: string;
  start_time: string; duration_minutes: number; capacity: number;
  hours_value: string | number; bonus_hours: string | number;
  schedule: OpportunitySchedule; created_by: string; created_at: string;
}

interface SignupRow {
  id: string; opportunity_id: string; student_email: string; student_name: string;
  state: SignupState; attended: boolean | null; wants_reminder: boolean;
  created_at: string; state_changed_by: string | null; state_reason: string | null;
}

interface HoursRow {
  id: string; student_email: string; student_name: string;
  signup_id: string | null; opportunity_id: string | null; opportunity_title: string | null;
  hours: string | number; source: HoursEntry["source"]; note: string | null;
  created_by: string; created_at: string;
  historical?: boolean | null;
}

interface HoursRequestRow {
  id: string; student_email: string; student_name: string; hours: string | number;
  justification: string; voucher_note: string | null; status: HoursRequest["status"];
  created_at: string; resolved_at: string | null; resolved_by: string | null;
}

interface AuditRow {
  id: string; actor: string; action: string; entity: string; entity_id: string;
  detail: string; at: string;
}

interface ClubRow {
  id: string; club_name: string; category: string; advisor1: string; advisor2: string | null;
  president_name: string; president_phone: string; president_email: string;
  club_email: string | null; social_handle: string | null; meeting_schedule: string;
  meeting_location: string; submitted_by: string; school_year: string; created_at: string;
  review_status: ClubReviewStatus | null; reviewed_by: string | null; reviewed_at: string | null;
}

// Only the columns the public /clubs page is allowed to see — selected
// explicitly in the query below, so president_phone/president_email/
// club_email never leave Postgres for that code path in the first place.
interface SafeClubRow {
  id: string; club_name: string; category: string; advisor1: string; advisor2: string | null;
  president_name: string; social_handle: string | null;
  meeting_schedule: string; meeting_location: string; school_year: string;
}

interface AnnouncementRow {
  id: string; body: string; active_until: string | null;
  created_by: string; created_at: string; kind: Announcement["kind"];
}

interface StudentMessageRow {
  id: string; student_email: string; body: string; author: string; created_at: string;
  signup_id: string | null;
}

function studentMessageFromRow(r: StudentMessageRow): StudentMessage {
  return {
    id: r.id, studentEmail: r.student_email, body: r.body, author: r.author,
    createdAt: r.created_at, signupId: r.signup_id,
  };
}

interface TaskRow {
  id: string; title: string; stage: TaskStage; event: string | null; assignee: string | null;
  created_by: string; created_at: string;
}

interface MessageRow {
  id: string; channel: MessageChannel; body: string; author: string; created_at: string;
}

interface PaperworkRow {
  id: string; title: string; type: string; state: PaperworkState;
  created_by: string; created_at: string;
}

// Postgres `numeric` columns come back from PostgREST as strings (to avoid
// silent float precision loss) — always coerce before doing arithmetic.
const num = (v: string | number): number => (typeof v === "number" ? v : parseFloat(v));

function oppFromRow(r: OpportunityRow): Opportunity {
  return {
    id: r.id, title: r.title, description: r.description, location: r.location,
    category: r.category ?? "",
    startsAt: r.starts_at, endsAt: r.ends_at, capacity: r.capacity, hoursValue: num(r.hours_value),
    color: r.color, imageUrl: r.image_url, status: r.status, publishAt: r.publish_at,
    createdBy: r.created_by, createdAt: r.created_at,
    eventId: r.event_id ?? r.id,
    seriesId: r.series_id ?? null,
    bonusHours: r.bonus_hours == null ? 0 : num(r.bonus_hours),
  };
}

function eventFromRow(r: OpportunityEventRow): OpportunityEvent {
  return {
    id: r.id, name: r.name, welcomeMessage: r.welcome_message, category: r.category ?? "",
    defaultLocation: r.default_location, color: r.color,
    createdBy: r.created_by, createdAt: r.created_at,
  };
}

function seriesFromRow(r: OpportunitySeriesRow): OpportunitySeries {
  return {
    id: r.id, eventId: r.event_id,
    template: {
      title: r.title, description: r.description, location: r.location,
      startTime: r.start_time, durationMinutes: r.duration_minutes, capacity: r.capacity,
      hoursValue: num(r.hours_value), bonusHours: num(r.bonus_hours),
    },
    // jsonb comes back already parsed by PostgREST. Its shape is guaranteed
    // coarsely by opportunity_series_schedule_shape_check and precisely by the
    // Zod schema every writer here runs it through before it is stored.
    schedule: r.schedule,
    createdBy: r.created_by, createdAt: r.created_at,
  };
}

function signupFromRow(r: SignupRow): import("../types").Signup {
  return {
    id: r.id, opportunityId: r.opportunity_id, studentEmail: r.student_email,
    studentName: r.student_name, state: r.state, attended: r.attended,
    wantsReminder: r.wants_reminder, createdAt: r.created_at,
    stateChangedBy: r.state_changed_by, stateReason: r.state_reason,
  };
}

function hoursFromRow(r: HoursRow): HoursEntry {
  return {
    id: r.id, studentEmail: r.student_email, studentName: r.student_name,
    signupId: r.signup_id, opportunityId: r.opportunity_id, opportunityTitle: r.opportunity_title,
    hours: num(r.hours), source: r.source, note: r.note, createdBy: r.created_by, createdAt: r.created_at,
    historical: r.historical ?? false,
  };
}

function hoursRequestFromRow(r: HoursRequestRow): HoursRequest {
  return {
    id: r.id, studentEmail: r.student_email, studentName: r.student_name,
    hours: num(r.hours), justification: r.justification, voucherNote: r.voucher_note,
    status: r.status, createdAt: r.created_at, resolvedAt: r.resolved_at, resolvedBy: r.resolved_by,
  };
}

function auditFromRow(r: AuditRow): AuditEvent {
  return { id: r.id, actor: r.actor, action: r.action, entity: r.entity, entityId: r.entity_id, detail: r.detail, at: r.at };
}

function clubFromRow(r: ClubRow): ClubSubmission {
  return {
    id: r.id, clubName: r.club_name, category: r.category, advisor1: r.advisor1, advisor2: r.advisor2,
    presidentName: r.president_name, presidentPhone: r.president_phone, presidentEmail: r.president_email,
    clubEmail: r.club_email, socialHandle: r.social_handle, meetingSchedule: r.meeting_schedule,
    meetingLocation: r.meeting_location, submittedBy: r.submitted_by, schoolYear: r.school_year,
    createdAt: r.created_at,
    reviewStatus: r.review_status ?? "pending",
    reviewedBy: r.reviewed_by, reviewedAt: r.reviewed_at,
  };
}

// Explicit allowlist, field by field — never spread a ClubRow/ClubSubmission
// and delete keys, so a future column added to club_submissions doesn't leak
// onto the public /clubs page by default.
function safeClubFromRow(r: SafeClubRow): SafeClub {
  return {
    id: r.id, clubName: r.club_name, category: r.category, advisor1: r.advisor1, advisor2: r.advisor2,
    presidentName: r.president_name, socialHandle: r.social_handle,
    meetingSchedule: r.meeting_schedule, meetingLocation: r.meeting_location,
    schoolYear: r.school_year,
  };
}

function announcementFromRow(r: AnnouncementRow): Announcement {
  return {
    id: r.id, body: r.body, activeUntil: r.active_until,
    createdBy: r.created_by, createdAt: r.created_at, kind: r.kind ?? "info",
  };
}

function taskFromRow(r: TaskRow): AsbTask {
  return { id: r.id, title: r.title, stage: r.stage, event: r.event, assignee: r.assignee, createdBy: r.created_by, createdAt: r.created_at };
}

function messageFromRow(r: MessageRow): AsbMessage {
  return { id: r.id, channel: r.channel, body: r.body, author: r.author, createdAt: r.created_at };
}

function paperworkFromRow(r: PaperworkRow): PaperworkItem {
  return { id: r.id, title: r.title, type: r.type, state: r.state, createdBy: r.created_by, createdAt: r.created_at };
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

async function logAudit(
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

type TriageRevertData =
  | { kind: "attendance"; signupId: string }
  | { kind: "hours_request"; requestId: string; awardedHoursEntryId: string | null }
  | { kind: "staffing"; cardId: string }
  | { kind: "clubs_batch"; clubIds: string[] }
  | { kind: "snooze"; cardId: string };

interface TriageHistoryRow {
  id: string; session_id: string; card_id: string; kind: TriageCard["kind"]; decision: TriageDecision;
  summary: string; actor: string; at: string; reverted_at: string | null; reverted_by: string | null;
  revert_data: TriageRevertData;
}

function triageHistoryEntryFromRow(r: TriageHistoryRow): TriageHistoryEntry {
  return {
    id: r.id, sessionId: r.session_id, cardId: r.card_id, kind: r.kind, decision: r.decision,
    summary: r.summary, actor: r.actor, at: r.at, revertedAt: r.reverted_at, revertedBy: r.reverted_by,
  };
}

function triageKindFromCardId(cardId: string): TriageCard["kind"] {
  if (cardId.startsWith("hoursreq:")) return "hours_request";
  if (cardId.startsWith("att:")) return "attendance";
  if (cardId.startsWith("staff:")) return "staffing";
  return "club_review"; // only "clubs:pending" is left
}

async function insertTriageHistory(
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
async function revertOneTriageEntry(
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

/** Mirrors mock.ts resolve(): active signups ordered by created_at, first
 * `capacity` are confirmed, the rest are waitlist. */
function resolveRows(rows: SignupRow[], capacity: number): ResolvedSignup[] {
  const sorted = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return sorted.map((r, i) => ({
    ...signupFromRow(r),
    slot: i < capacity ? "confirmed" : "waitlist",
    position: i < capacity ? i + 1 : i - capacity + 1,
  }));
}

async function fetchOpportunityRow(sb: SupabaseClient, id: string): Promise<OpportunityRow | null> {
  const { data, error } = await sb.from("opportunities").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`opportunities select failed: ${error.message}`);
  return data as OpportunityRow | null;
}

async function fetchActiveSignupRows(sb: SupabaseClient, opportunityIds?: string[]): Promise<SignupRow[]> {
  if (opportunityIds?.length === 0) return [];
  return fetchAllRows<SignupRow>("signups select failed", (from, to) => {
    let query = sb.from("signups").select("*").eq("state", "active");
    if (opportunityIds) query = query.in("opportunity_id", opportunityIds);
    return query.order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, to);
  });
}

async function resolveForOpportunity(sb: SupabaseClient, opportunityId: string): Promise<ResolvedSignup[]> {
  const [oppRow, rows] = await Promise.all([
    fetchOpportunityRow(sb, opportunityId),
    fetchActiveSignupRows(sb, [opportunityId]),
  ]);
  return resolveRows(rows, oppRow?.capacity ?? 0);
}

async function withCounts(sb: SupabaseClient, o: Opportunity): Promise<OpportunityWithCounts> {
  const { count, error } = await sb
    .from("signups").select("id", { count: "exact", head: true })
    .eq("opportunity_id", o.id).eq("state", "active");
  if (error) throw new Error(`signups count failed: ${error.message}`);
  const active = count ?? 0;
  const confirmedCount = Math.min(active, o.capacity);
  return { ...o, confirmedCount, waitlistCount: active - confirmedCount, spotsLeft: Math.max(0, o.capacity - confirmedCount) };
}

// --- Parent events, series, and recurrence ---------------------------------

/** What a student is allowed to see on the board — the same filter
 *  listOpportunities applies when `includeHidden` is false. */
const VISIBLE_SHIFT_STATUSES: OpportunityStatus[] = ["open", "closed"];

/** One `in (...)` query for the active-signup counts of ANY number of
 *  opportunities. Every plan read goes through this rather than a per-shift
 *  `count: exact` head request — a 40-date series would otherwise be 40 round
 *  trips just to render "spots left". */
async function bulkActiveCounts(sb: SupabaseClient, ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (ids.length === 0) return counts;
  const rows = await fetchAllRows<{ opportunity_id: string }>("signups count failed", (from, to) => sb
    .from("signups").select("opportunity_id").in("opportunity_id", ids).eq("state", "active")
    .order("id", { ascending: true })
    .range(from, to));
  for (const r of rows) {
    counts.set(r.opportunity_id, (counts.get(r.opportunity_id) ?? 0) + 1);
  }
  return counts;
}

function attachCounts(o: Opportunity, active: number): OpportunityWithCounts {
  const confirmedCount = Math.min(active, o.capacity);
  return {
    ...o,
    confirmedCount,
    waitlistCount: active - confirmedCount,
    spotsLeft: Math.max(0, o.capacity - confirmedCount),
  };
}

/** The `opportunities` insert payload for one dated shift of a template. The
 *  single place shift columns are named, so createEventPlan, copyEvent and a
 *  series schedule change cannot drift apart. */
function shiftInsert(input: {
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
function templateOfRow(r: OpportunityRow): ShiftTemplate {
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
async function loadPlans(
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

/** Best-effort directory sync — never blocks the primary write it's attached to. */
async function touchStudent(sb: SupabaseClient, email: string, name: string): Promise<void> {
  try {
    await sb.from("students").upsert({ email, name }, { onConflict: "email" });
  } catch {
    // non-critical
  }
}

/** Splits an array into fixed-size slices, preserving order. Used to turn a
 *  big bulk write (e.g. importRoster's 1000+ rows) into a handful of batched
 *  upserts instead of one round trip per row. */
function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));
  return batches;
}

// PostgREST truncates collection responses at supabase/config.toml's
// max_rows (1,000 here). The imported roster already contains more than
// 1,000 historical-hours rows, so every read that promises a complete set
// must page explicitly rather than silently accepting the first response.
const SUPABASE_PAGE_SIZE = 1000;

type PageResult<T> = PromiseLike<{
  data: T[] | null;
  error: { message: string } | null;
}>;

async function fetchAllRows<T>(
  errorPrefix: string,
  fetchPage: (from: number, to: number) => PageResult<T>,
): Promise<T[]> {
  const rows: T[] = [];
  while (true) {
    const { data, error } = await fetchPage(rows.length, rows.length + SUPABASE_PAGE_SIZE - 1);
    if (error) throw new Error(`${errorPrefix}: ${error.message}`);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < SUPABASE_PAGE_SIZE) return rows;
  }
}

// ---------------------------------------------------------------------------
// DataAPI implementation
// ---------------------------------------------------------------------------

export const supabaseDb: DataAPI = {
  async getAccount(email) {
    const sb = client();
    const { data, error } = await sb.from("accounts").select("*").eq("email", email.trim().toLowerCase()).maybeSingle();
    if (error) throw new Error(`accounts select failed: ${error.message}`);
    return data ? accountFromRow(data as AccountRow) : null;
  },

  async createAccount({ email, name, passwordHash, role }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { data, error } = await sb.from("accounts")
      .insert({ email: normalized, name, password_hash: passwordHash, role })
      .select().single();
    if (error) {
      if (error.code === "23505") throw new Error("An account with that email already exists.");
      throw new Error(`accounts insert failed: ${error.message}`);
    }
    const account = accountFromRow(data as AccountRow);
    await touchStudent(sb, normalized, name);
    await logAudit(sb, normalized, "account.create", "account", normalized, `Account created: ${name}`);
    return account;
  },

  async setAccountPassword({ email, passwordHash, actor }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { data: current, error: selectError } = await sb.from("accounts")
      .select("name, session_generation").eq("email", normalized).maybeSingle();
    if (selectError) throw new Error(`accounts select failed: ${selectError.message}`);
    if (!current) throw new Error("No account found for that email.");
    const nextGeneration = ((current as { session_generation: number | null }).session_generation ?? 1) + 1;
    const { error } = await sb.from("accounts")
      .update({ password_hash: passwordHash, session_generation: nextGeneration, updated_at: new Date().toISOString() })
      .eq("email", normalized);
    if (error) throw new Error(`accounts update failed: ${error.message}`);
    await logAudit(sb, actor, "account.password_reset", "account", normalized, `Password reset for ${(current as { name: string }).name}`);
  },

  async setAccountStatus({ email, status, actor }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { data: before, error: readError } = await sb.from("accounts")
      .select("name, status").eq("email", normalized).maybeSingle();
    if (readError) throw new Error(`accounts select failed: ${readError.message}`);
    if (!before) throw new Error("No account found for that email.");
    const prevStatus = (before as { status: AccountStatus | null }).status ?? "active";
    if (prevStatus === status) return; // no-op, nothing to log
    const { error } = await sb.from("accounts")
      .update({ status, updated_at: new Date().toISOString() }).eq("email", normalized);
    if (error) throw new Error(`accounts update failed: ${error.message}`);
    const verb = status === "active" ? "restored" : status === "deactivated" ? "deactivated" : "deleted";
    await logAudit(sb, actor, "account.status", "account", normalized,
      `${(before as { name: string }).name} ${verb} (was ${prevStatus})`);
  },

  async permanentlyDeleteStudent({ email, actor }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { error } = await sb.rpc("permanently_delete_student", {
      p_email: normalized,
      p_actor: actor,
    });
    if (error) throw new Error(`student deletion failed: ${error.message}`);
  },

  async setAccountName({ email, name, actor }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const trimmed = name.trim();
    // Works even for a roster-only person with no login account yet — this
    // is also the fix for a typo'd import, not just a registered account.
    const { data: before, error: readError } = await sb.from("accounts")
      .select("name").eq("email", normalized).maybeSingle();
    if (readError) throw new Error(`accounts select failed: ${readError.message}`);
    if (before) {
      const { error } = await sb.from("accounts")
        .update({ name: trimmed, updated_at: new Date().toISOString() }).eq("email", normalized);
      if (error) throw new Error(`accounts update failed: ${error.message}`);
    }
    await touchStudent(sb, normalized, trimmed);
    await logAudit(sb, actor, "account.rename", "account", normalized,
      `Renamed to ${trimmed}${before ? ` (was ${(before as { name: string }).name})` : ""}`);
  },

  async renameStudentEmail({ oldEmail, newEmail, actor }) {
    const sb = client();
    const from = oldEmail.trim().toLowerCase();
    const to = newEmail.trim().toLowerCase();
    if (from === to) return;
    const { data: existing, error: existingError } = await sb.from("accounts")
      .select("email").eq("email", from).maybeSingle();
    if (existingError) throw new Error(`accounts select failed: ${existingError.message}`);
    if (!existing) throw new Error("No account found for that email.");
    const { data: taken, error: takenError } = await sb.from("accounts")
      .select("email").eq("email", to).maybeSingle();
    if (takenError) throw new Error(`accounts select failed: ${takenError.message}`);
    if (taken) throw new Error("An account with that email already exists.");

    const { error: accountsError } = await sb.from("accounts")
      .update({ email: to, updated_at: new Date().toISOString() }).eq("email", from);
    if (accountsError) throw new Error(`accounts update failed: ${accountsError.message}`);
    const { error: studentsError } = await sb.from("students").update({ email: to }).eq("email", from);
    if (studentsError) throw new Error(`students update failed: ${studentsError.message}`);
    const { error: signupsError } = await sb.from("signups").update({ student_email: to }).eq("student_email", from);
    if (signupsError) throw new Error(`signups update failed: ${signupsError.message}`);
    const { error: hoursError } = await sb.from("hours_entries").update({ student_email: to }).eq("student_email", from);
    if (hoursError) throw new Error(`hours_entries update failed: ${hoursError.message}`);
    const { error: requestsError } = await sb.from("hours_requests").update({ student_email: to }).eq("student_email", from);
    if (requestsError) throw new Error(`hours_requests update failed: ${requestsError.message}`);
    const { error: messagesError } = await sb.from("student_messages").update({ student_email: to }).eq("student_email", from);
    if (messagesError) throw new Error(`student_messages update failed: ${messagesError.message}`);

    await logAudit(sb, actor, "account.email_change", "account", to, `Email changed from ${from} to ${to}`);
  },

  async listOpportunities(opts) {
    const sb = client();
    let q = sb.from("opportunities").select("*");
    if (!opts?.includeHidden) q = q.in("status", ["open", "closed"]);
    const { data, error } = await q.order("starts_at", { ascending: true });
    if (error) throw new Error(`opportunities list failed: ${error.message}`);
    const opps = (data ?? []).map((r) => oppFromRow(r as OpportunityRow));
    if (opps.length === 0) return [];

    // One bulk count query for every opportunity on the page instead of one
    // withCounts() round trip per opportunity — the ~26-query student home
    // page and the admin dashboard's opportunity list both funnel through
    // here, and N separate `count: exact` queries against a shared-CPU
    // free-tier Postgres is the single biggest hit on Monday's load.
    const activeCounts = await bulkActiveCounts(sb, opps.map((o) => o.id));
    return opps.map((o) => attachCounts(o, activeCounts.get(o.id) ?? 0));
  },

  async getOpportunity(id) {
    const sb = client();
    const row = await fetchOpportunityRow(sb, id);
    if (!row) return null;
    return withCounts(sb, oppFromRow(row));
  },

  async createOpportunity(input) {
    const sb = client();

    // An omitted eventId means the caller predates parent events (admin
    // quick-add, the Gatsby create_event action). Wrap the shift in its own
    // single-shift event, field for field the way 0013's backfill wrapped
    // every legacy row — same title, same description as the welcome message,
    // same category/color, and 'Room 803' for an empty location.
    let eventId = input.eventId;
    if (!eventId) {
      const { data: evData, error: evErr } = await sb.from("opportunity_events").insert({
        name: input.title, welcome_message: input.description, category: input.category ?? "",
        default_location: input.location || "Room 803", color: input.color,
        created_by: input.createdBy,
      }).select().single();
      if (evErr) throw new Error(`opportunity_events insert failed: ${evErr.message}`);
      eventId = (evData as OpportunityEventRow).id;
    }

    const { data, error } = await sb.from("opportunities").insert({
      title: input.title, description: input.description, location: input.location,
      category: input.category ?? "", starts_at: input.startsAt, ends_at: input.endsAt, capacity: input.capacity,
      hours_value: input.hoursValue, color: input.color, image_url: input.imageUrl ?? null,
      status: input.status, publish_at: input.publishAt ?? null, created_by: input.createdBy,
      event_id: eventId, series_id: input.seriesId ?? null, bonus_hours: input.bonusHours ?? 0,
    }).select().single();
    if (error) {
      // Compensate the wrapper event we just minted; without this a failed
      // shift insert leaves a childless event on the planner screen.
      if (!input.eventId && eventId) await sb.from("opportunity_events").delete().eq("id", eventId);
      throw new Error(`opportunities insert failed: ${error.message}`);
    }
    const o = oppFromRow(data as OpportunityRow);
    await logAudit(sb, input.createdBy, "opportunity.create", "opportunity", o.id, `Created "${o.title}" (${o.capacity} spots)`);
    return o;
  },

  async updateOpportunity(id, patch, actor) {
    const sb = client();
    const before = await fetchOpportunityRow(sb, id);
    if (!before) throw new Error("opportunity not found");
    const beforeOpp = oppFromRow(before);

    const dbPatch: Record<string, unknown> = {};
    if ("title" in patch) dbPatch.title = patch.title;
    if ("description" in patch) dbPatch.description = patch.description;
    if ("location" in patch) dbPatch.location = patch.location;
    if ("category" in patch) dbPatch.category = patch.category;
    if ("startsAt" in patch) dbPatch.starts_at = patch.startsAt;
    if ("endsAt" in patch) dbPatch.ends_at = patch.endsAt;
    if ("capacity" in patch) dbPatch.capacity = patch.capacity;
    if ("hoursValue" in patch) dbPatch.hours_value = patch.hoursValue;
    if ("color" in patch) dbPatch.color = patch.color;
    if ("imageUrl" in patch) dbPatch.image_url = patch.imageUrl;
    if ("status" in patch) dbPatch.status = patch.status;
    if ("publishAt" in patch) dbPatch.publish_at = patch.publishAt;
    if ("createdBy" in patch) dbPatch.created_by = patch.createdBy;
    if ("eventId" in patch) dbPatch.event_id = patch.eventId;
    if ("seriesId" in patch) dbPatch.series_id = patch.seriesId;
    if ("bonusHours" in patch) dbPatch.bonus_hours = patch.bonusHours;

    const { data, error } = await sb.from("opportunities").update(dbPatch).eq("id", id).select().single();
    if (error) throw new Error(`opportunities update failed: ${error.message}`);
    const after = oppFromRow(data as OpportunityRow);

    const changed = Object.keys(patch).filter(
      (k) => (beforeOpp as unknown as Record<string, unknown>)[k] !== (after as unknown as Record<string, unknown>)[k],
    );
    await logAudit(sb, actor, "opportunity.update", "opportunity", after.id, `Edited "${after.title}": ${changed.join(", ") || "no-op"}`);
    return after;
  },

  async deleteOpportunity(id, actor) {
    const sb = client();
    const row = await fetchOpportunityRow(sb, id);
    if (!row) throw new NotFoundError(`opportunity ${id} not found`);
    const { error } = await sb.from("opportunities").delete().eq("id", id);
    if (error) throw new Error(`opportunities delete failed: ${error.message}`);
    await logAudit(sb, actor, "opportunity.delete", "opportunity", id, `Deleted "${row.title}"`);
  },

  // --- Parent events, series, and recurrence -------------------------------

  async listEventPlans(opts) {
    return loadPlans(client(), { includeHidden: opts?.includeHidden });
  },

  // ONE `in (...)` select over opportunity_events, constant in the number of
  // ids. Callers that need an event's name beside a shift they already have
  // would otherwise pay for a full listEventPlans() — every event, every
  // series, every shift, plus a bulk signup count — to read one string.
  async getEventsByIds(ids) {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) return [];
    const { data, error } = await client()
      .from("opportunity_events").select("*").in("id", unique);
    if (error) throw new Error(`opportunity_events select failed: ${error.message}`);
    return ((data ?? []) as OpportunityEventRow[]).map(eventFromRow);
  },

  async getEventPlan(eventId) {
    const plans = await loadPlans(client(), { eventIds: [eventId], includeHidden: true });
    return plans[0] ?? null;
  },

  async getEventPlanForOpportunity(opportunityId) {
    const sb = client();
    const row = await fetchOpportunityRow(sb, opportunityId);
    if (!row) return null;
    const plans = await loadPlans(sb, { eventIds: [row.event_id ?? row.id], includeHidden: true });
    return plans[0] ?? null;
  },

  async getPublicOpportunityDetail(opportunityId) {
    const sb = client();
    const row = await fetchOpportunityRow(sb, opportunityId);
    if (!row) return null;

    // The occurrence page needs only public sibling shifts, never planner
    // series or hidden shifts. Counts stay bulked into one request.
    const eventId = row.event_id ?? row.id;
    const { data, error } = await sb.from("opportunities").select("*")
      .eq("event_id", eventId).in("status", VISIBLE_SHIFT_STATUSES)
      .order("starts_at", { ascending: true });
    if (error) throw new Error(`opportunities select failed: ${error.message}`);
    const shiftRows = (data ?? []) as OpportunityRow[];
    const counts = await bulkActiveCounts(sb, shiftRows.map((shift) => shift.id));
    const siblings = shiftRows.map((shift) => attachCounts(oppFromRow(shift), counts.get(shift.id) ?? 0));
    const opportunity = siblings.find((shift) => shift.id === opportunityId);
    if (!opportunity) return null;

    if (siblings.length < 2) return { opportunity, event: null, siblings };
    const { data: eventData, error: eventError } = await sb.from("opportunity_events").select("*")
      .eq("id", eventId).maybeSingle();
    if (eventError) throw new Error(`opportunity_events select failed: ${eventError.message}`);
    return { opportunity, event: eventData ? eventFromRow(eventData as OpportunityEventRow) : null, siblings };
  },

  /**
   * Atomicity, stated honestly: this is an ORDERED INSERT WITH COMPENSATION,
   * not a transaction. The Supabase JS client speaks PostgREST, which has no
   * multi-statement transaction, so the only real transaction available would
   * be a `plpgsql` function called through `rpc` — and adding one means a new
   * migration, which this wave may not write. See the report: a follow-up
   * migration adding `create_event_plan(...)` is recommended, and this method
   * should become a one-line `sb.rpc(...)` when it lands.
   *
   * What is guaranteed today:
   *   - The schedule is expanded and validated BEFORE the first write, so the
   *     common failure (a bad recurrence rule) never touches the database.
   *   - Every occurrence is ONE `insert` of an array. PostgREST runs that as a
   *     single statement in its own implicit transaction, so a student can
   *     never see half a series: either all the dates exist or none do.
   *   - Any failure after the event row exists deletes that event, which
   *     cascades to opportunity_series and opportunities per 0013's foreign
   *     keys, so no orphan survives a normal error.
   *
   * The failure window: between the event insert succeeding and the shift
   * insert finishing (one to two round trips), a concurrent reader can see an
   * event with no shifts. If the process dies in that window — or the
   * compensating delete itself fails — a childless, shiftless event row is
   * left behind. It has no shifts, so nobody can sign up for anything, and the
   * planner shows an empty event to delete. That is the whole blast radius,
   * and it is why the ordering is event -> series -> shifts and never the
   * reverse.
   */
  async createEventPlan({ event, series, shifts, status, publishAt, imageUrl, actor }) {
    const sb = client();

    // Expanded first, on purpose — see the doc comment above. expandSchedule
    // runs the payload through opportunityScheduleSchema, so an over-long or
    // malformed rule throws a ZodError with nothing written, and the dates it
    // returns are exactly the ones the planner preview drew.
    const occurrences = series?.schedule ? expandSchedule(series.schedule, series.template) : [];

    const { data: evData, error: evErr } = await sb.from("opportunity_events").insert({
      name: event.name, welcome_message: event.welcomeMessage, category: event.category ?? "",
      default_location: event.defaultLocation || "Room 803", color: event.color,
      created_by: event.createdBy || actor,
    }).select().single();
    if (evErr) throw new Error(`opportunity_events insert failed: ${evErr.message}`);
    const eventRow = evData as OpportunityEventRow;

    try {
      let seriesId: string | null = null;
      if (series?.schedule) {
        const t = series.template;
        const { data: serData, error: serErr } = await sb.from("opportunity_series").insert({
          event_id: eventRow.id, title: t.title, description: t.description, location: t.location,
          start_time: t.startTime, duration_minutes: t.durationMinutes, capacity: t.capacity,
          hours_value: t.hoursValue, bonus_hours: t.bonusHours, schedule: series.schedule,
          created_by: actor,
        }).select().single();
        if (serErr) throw new Error(`opportunity_series insert failed: ${serErr.message}`);
        seriesId = (serData as OpportunitySeriesRow).id;
      }

      const common = {
        eventId: eventRow.id, status, publishAt: publishAt ?? null, imageUrl: imageUrl ?? null,
        color: event.color, category: event.category ?? "", createdBy: actor,
      };
      const rows = [
        ...occurrences.map((o) => shiftInsert({
          ...common, seriesId, template: series!.template, startsAt: o.startsAt, endsAt: o.endsAt,
        })),
        // Explicit shifts are IN ADDITION to the expanded ones and are never
        // attached to the series: they were not generated by the rule, so a
        // later "change all occurrences" must not silently claim them.
        ...(shifts ?? []).map((s) => shiftInsert({
          ...common, seriesId: null, template: s.template, startsAt: s.startsAt, endsAt: s.endsAt,
        })),
      ];
      // One statement for every date. A 40-date series is one insert, not 40.
      if (rows.length > 0) {
        const { error: shiftErr } = await sb.from("opportunities").insert(rows);
        if (shiftErr) throw new Error(`opportunities bulk insert failed: ${shiftErr.message}`);
      }
    } catch (err) {
      // Compensation. `on delete cascade` from opportunity_events carries the
      // series and the shifts (and signups already cascade from shifts), so
      // one delete undoes everything this method wrote.
      await sb.from("opportunity_events").delete().eq("id", eventRow.id);
      throw err;
    }

    await logAudit(sb, actor, "event.create", "event", eventRow.id,
      `Created event "${event.name}" with ${occurrences.length + (shifts?.length ?? 0)} shift(s)` +
      `${series?.schedule ? ` from a ${series.schedule.kind} schedule` : ""}`);

    const plans = await loadPlans(sb, { eventIds: [eventRow.id], includeHidden: true });
    if (!plans[0]) throw new Error("event plan vanished immediately after creation");
    return plans[0];
  },

  async copyEvent({ eventId, firstDate, name, status, actor }) {
    const sb = client();
    const [evRes, serRes, shiftRes] = await Promise.all([
      sb.from("opportunity_events").select("*").eq("id", eventId).maybeSingle(),
      sb.from("opportunity_series").select("*").eq("event_id", eventId)
        .order("created_at", { ascending: true }),
      sb.from("opportunities").select("*").eq("event_id", eventId)
        .order("starts_at", { ascending: true }),
    ]);
    if (evRes.error) throw new Error(`opportunity_events select failed: ${evRes.error.message}`);
    if (serRes.error) throw new Error(`opportunity_series select failed: ${serRes.error.message}`);
    if (shiftRes.error) throw new Error(`opportunities select failed: ${shiftRes.error.message}`);
    const sourceEvent = evRes.data as OpportunityEventRow | null;
    if (!sourceEvent) throw new Error("event not found");
    const sourceShifts = (shiftRes.data ?? []) as OpportunityRow[];
    const sourceSeries = (serRes.data ?? []) as OpportunitySeriesRow[];

    // ONE delta for the whole event, measured from its earliest date, so a
    // three-day event stays three days long instead of collapsing onto one.
    const delta = sourceShifts.length > 0
      ? daysBetweenSchoolDates(schoolDateOf(sourceShifts[0].starts_at), firstDate)
      : 0;
    const copyStatus: OpportunityStatus = status ?? "draft";

    const { data: newEvData, error: newEvErr } = await sb.from("opportunity_events").insert({
      name: name ?? `${sourceEvent.name} (copy)`,
      welcome_message: sourceEvent.welcome_message, category: sourceEvent.category ?? "",
      default_location: sourceEvent.default_location, color: sourceEvent.color, created_by: actor,
    }).select().single();
    if (newEvErr) throw new Error(`opportunity_events insert failed: ${newEvErr.message}`);
    const newEvent = newEvData as OpportunityEventRow;

    try {
      // The copy's repeat rules become explicit `dates` schedules holding the
      // SHIFTED dates the source actually produced. Shifting "the 2nd Tuesday
      // of every month" by 9 days has no correct answer — shifting the dates
      // it landed on does — and this keeps the copied occurrences editable as
      // a series instead of silently degrading them to one-offs. Ids are
      // minted client-side so old-series -> new-series stays a pure in-memory
      // mapping rather than depending on insert-return ordering.
      const datesBySeries = new Map<string, SchoolDate[]>();
      for (const r of sourceShifts) {
        if (!r.series_id) continue;
        const list = datesBySeries.get(r.series_id) ?? [];
        list.push(shiftDateBy(schoolDateOf(r.starts_at), delta));
        datesBySeries.set(r.series_id, list);
      }
      const seriesIdMap = new Map<string, string>();
      const seriesRows: Record<string, unknown>[] = [];
      for (const s of sourceSeries) {
        const dates = [...new Set(datesBySeries.get(s.id) ?? [])].sort();
        // A `dates` schedule must be non-empty (0013's shape check). A series
        // that produced nothing has nothing to copy.
        if (dates.length === 0) continue;
        const newId = crypto.randomUUID();
        seriesIdMap.set(s.id, newId);
        seriesRows.push({
          id: newId, event_id: newEvent.id, title: s.title, description: s.description,
          location: s.location, start_time: s.start_time, duration_minutes: s.duration_minutes,
          capacity: s.capacity, hours_value: s.hours_value, bonus_hours: s.bonus_hours,
          schedule: { kind: "dates", dates }, created_by: actor,
        });
      }
      if (seriesRows.length > 0) {
        const { error } = await sb.from("opportunity_series").insert(seriesRows);
        if (error) throw new Error(`opportunity_series bulk insert failed: ${error.message}`);
      }

      // Structure only. Nothing about signups, attendance or hours is read
      // here, let alone written — a copy starts with an empty roster by
      // construction, not by remembering to clear one.
      const shiftRows = sourceShifts.map((r) => {
        const template = templateOfRow(r);
        const date = shiftDateBy(schoolDateOf(r.starts_at), delta);
        const startsAt = schoolWallClockToInstant(date, template.startTime);
        return shiftInsert({
          eventId: newEvent.id,
          seriesId: r.series_id ? seriesIdMap.get(r.series_id) ?? null : null,
          template,
          startsAt: startsAt.toISOString(),
          endsAt: new Date(startsAt.getTime() + template.durationMinutes * 60_000).toISOString(),
          status: copyStatus,
          publishAt: copyStatus === "scheduled" ? r.publish_at : null,
          imageUrl: r.image_url, color: r.color, category: r.category ?? "", createdBy: actor,
        });
      });
      if (shiftRows.length > 0) {
        const { error } = await sb.from("opportunities").insert(shiftRows);
        if (error) throw new Error(`opportunities bulk insert failed: ${error.message}`);
      }
    } catch (err) {
      await sb.from("opportunity_events").delete().eq("id", newEvent.id);
      throw err;
    }

    await logAudit(sb, actor, "event.copy", "event", newEvent.id,
      `Copied "${sourceEvent.name}" to ${firstDate} (${sourceShifts.length} shift(s), ` +
      `${delta >= 0 ? "+" : ""}${delta} day(s), status ${copyStatus}, no signups carried over)`);

    const plans = await loadPlans(sb, { eventIds: [newEvent.id], includeHidden: true });
    if (!plans[0]) throw new Error("event plan vanished immediately after copy");
    return plans[0];
  },

  async updateSeries({ seriesId, opportunityId, scope, template, schedule, actor }) {
    const sb = client();
    const [serRes, pivot] = await Promise.all([
      sb.from("opportunity_series").select("*").eq("id", seriesId).maybeSingle(),
      fetchOpportunityRow(sb, opportunityId),
    ]);
    if (serRes.error) throw new Error(`opportunity_series select failed: ${serRes.error.message}`);
    const seriesRow = serRes.data as OpportunitySeriesRow | null;
    if (!seriesRow) throw new Error("series not found");
    if (!pivot) throw new Error("opportunity not found");
    const series = seriesFromRow(seriesRow);
    // The pivot has to actually belong to this series' event. Without this,
    // a mismatched (seriesId, opportunityId) pair is accepted and the edit
    // proceeds using a STRANGER'S occurrence as the presentation source and
    // the split point — stamping one event's colour, status and publish time
    // across another event's shifts. mock.ts:736 already rejects it, so the
    // same call was failing loudly in dev and succeeding destructively in
    // production. Same message as the mock so both backends read alike.
    if (pivot.event_id && pivot.event_id !== series.eventId) {
      throw new Error("That shift does not belong to this event.");
    }
    const pivotDate = schoolDateOf(pivot.starts_at);
    // Presentation is inherited from the occurrence being edited rather than
    // re-fetched from the event — one fewer round trip, and identical values.
    const presentation = {
      color: pivot.color, category: pivot.category ?? "",
      imageUrl: pivot.image_url, status: pivot.status, publishAt: pivot.publish_at,
    };

    // --- "occurrence": one date becomes a deliberate exception -------------
    if (scope === "occurrence") {
      const merged: ShiftTemplate = { ...templateOfRow(pivot), ...template };
      const startsAt = schoolWallClockToInstant(pivotDate, merged.startTime);
      const { error } = await sb.from("opportunities").update({
        title: merged.title, description: merged.description, location: merged.location,
        capacity: merged.capacity, hours_value: merged.hoursValue, bonus_hours: merged.bonusHours,
        starts_at: startsAt.toISOString(),
        ends_at: new Date(startsAt.getTime() + merged.durationMinutes * 60_000).toISOString(),
        // Detached: a later "change all occurrences" must not undo a
        // deliberate exception, and the only way to guarantee that is for the
        // row to stop being a member of the series.
        series_id: null,
      }).eq("id", opportunityId);
      if (error) throw new Error(`opportunities update failed: ${error.message}`);
      await logAudit(sb, actor, "series.update", "opportunity", opportunityId,
        `Edited only the ${pivotDate} occurrence of "${series.template.title}" — detached from the series`
        + (schedule ? " (schedule change ignored at occurrence scope)" : ""));
      const plans = await loadPlans(sb, { eventIds: [series.eventId], includeHidden: true });
      if (!plans[0]) throw new Error("event plan not found after series edit");
      return plans[0];
    }

    // --- "future" / "series": one query for every occurrence of the rule ---
    const { data: memberData, error: memberErr } = await sb
      .from("opportunities").select("*").eq("series_id", seriesId)
      .order("starts_at", { ascending: true });
    if (memberErr) throw new Error(`opportunities select failed: ${memberErr.message}`);
    const members = (memberData ?? []) as OpportunityRow[];
    const isFuture = scope === "future";
    const pivotTime = new Date(pivot.starts_at).getTime();
    const targets = isFuture
      ? members.filter((r) => new Date(r.starts_at).getTime() >= pivotTime)
      : members;
    const earlier = isFuture ? members.filter((r) => new Date(r.starts_at).getTime() < pivotTime) : [];

    const mergedTemplate: ShiftTemplate = { ...series.template, ...template };
    // At "future" scope a new rule may only claim dates from the pivot onward;
    // otherwise a "this and future" edit would resurrect past dates.
    const rawDates = schedule
      ? expandSchedule(schedule, mergedTemplate).filter((o) => !isFuture || o.date >= pivotDate)
      : null;

    // The series row the targets end up on. "future" SPLITS: a new series
    // carries the new template forward and the earlier occurrences keep the
    // old one, which is the only way both halves stay independently editable.
    let targetSeriesId = seriesId;
    if (isFuture) {
      const forwardSchedule: OpportunitySchedule = schedule
        ?? { kind: "dates", dates: targets.map((r) => schoolDateOf(r.starts_at)) };
      const { data: newSer, error: newSerErr } = await sb.from("opportunity_series").insert({
        event_id: series.eventId, title: mergedTemplate.title,
        description: mergedTemplate.description, location: mergedTemplate.location,
        start_time: mergedTemplate.startTime, duration_minutes: mergedTemplate.durationMinutes,
        capacity: mergedTemplate.capacity, hours_value: mergedTemplate.hoursValue,
        bonus_hours: mergedTemplate.bonusHours,
        // A `dates` schedule must be non-empty; fall back to the pivot's own
        // date so a split whose forward half is empty still stores a legal rule.
        schedule: forwardSchedule.kind === "dates" && forwardSchedule.dates.length === 0
          ? { kind: "dates", dates: [pivotDate] }
          : forwardSchedule,
        created_by: actor,
      }).select().single();
      if (newSerErr) throw new Error(`opportunity_series insert failed: ${newSerErr.message}`);
      targetSeriesId = (newSer as OpportunitySeriesRow).id;

      // The old rule keeps only the dates it still owns. Rewriting it as an
      // explicit `dates` list is well-defined for all four schedule kinds,
      // unlike trying to truncate a monthly-by-weekday rule in place.
      if (earlier.length > 0) {
        const { error } = await sb.from("opportunity_series")
          .update({ schedule: { kind: "dates", dates: earlier.map((r) => schoolDateOf(r.starts_at)) } })
          .eq("id", seriesId);
        if (error) throw new Error(`opportunity_series update failed: ${error.message}`);
      } else {
        // Nothing earlier survives, so the old rule describes nothing. Its FK
        // is `on delete set null`, and it has no remaining occurrences anyway.
        const { error } = await sb.from("opportunity_series").delete().eq("id", seriesId);
        if (error) throw new Error(`opportunity_series delete failed: ${error.message}`);
      }
    } else {
      const { error } = await sb.from("opportunity_series").update({
        title: mergedTemplate.title, description: mergedTemplate.description,
        location: mergedTemplate.location, start_time: mergedTemplate.startTime,
        duration_minutes: mergedTemplate.durationMinutes, capacity: mergedTemplate.capacity,
        hours_value: mergedTemplate.hoursValue, bonus_hours: mergedTemplate.bonusHours,
        ...(schedule ? { schedule } : {}),
      }).eq("id", seriesId);
      if (error) throw new Error(`opportunity_series update failed: ${error.message}`);
    }

    const shiftCommon = {
      eventId: series.eventId, seriesId: targetSeriesId, template: mergedTemplate,
      status: presentation.status, publishAt: presentation.publishAt,
      imageUrl: presentation.imageUrl, color: presentation.color,
      category: presentation.category, createdBy: actor,
    };
    const stamp = (date: SchoolDate, id?: string) => {
      const startsAt = schoolWallClockToInstant(date, mergedTemplate.startTime);
      const row = shiftInsert({
        ...shiftCommon, startsAt: startsAt.toISOString(),
        endsAt: new Date(startsAt.getTime() + mergedTemplate.durationMinutes * 60_000).toISOString(),
      });
      return id ? { ...row, id } : row;
    };

    const kept: SchoolDate[] = [];
    const cancelled: string[] = [];
    let addedCount = 0;
    let deletedCount = 0;

    if (!rawDates) {
      // Template-only edit: every target keeps its own date and is re-stamped
      // in ONE upsert, whatever the occurrence count.
      if (targets.length > 0) {
        const rows = targets.map((r) => stamp(schoolDateOf(r.starts_at), r.id));
        const { error } = await sb.from("opportunities").upsert(rows);
        if (error) throw new Error(`opportunities upsert failed: ${error.message}`);
        kept.push(...targets.map((r) => schoolDateOf(r.starts_at)));
      }
    } else {
      const wanted = new Set(rawDates.map((o) => o.date));
      const byDate = new Map<SchoolDate, OpportunityRow>();
      for (const r of targets) byDate.set(schoolDateOf(r.starts_at), r);

      const survivors = targets.filter((r) => wanted.has(schoolDateOf(r.starts_at)));
      const doomed = targets.filter((r) => !wanted.has(schoolDateOf(r.starts_at)));
      // One `in (...)` for the whole removal set — a roster check must never
      // be one query per date.
      const doomedCounts = await bulkActiveCounts(sb, doomed.map((r) => r.id));
      const droppable = doomed.filter((r) => (doomedCounts.get(r.id) ?? 0) === 0);
      const staffed = doomed.filter((r) => (doomedCounts.get(r.id) ?? 0) > 0);

      if (survivors.length > 0) {
        const rows = survivors.map((r) => stamp(schoolDateOf(r.starts_at), r.id));
        const { error } = await sb.from("opportunities").upsert(rows);
        if (error) throw new Error(`opportunities upsert failed: ${error.message}`);
        kept.push(...survivors.map((r) => schoolDateOf(r.starts_at)));
      }
      const newDates = [...wanted].filter((d) => !byDate.has(d)).sort();
      if (newDates.length > 0) {
        const { error } = await sb.from("opportunities").insert(newDates.map((d) => stamp(d)));
        if (error) throw new Error(`opportunities bulk insert failed: ${error.message}`);
        addedCount = newDates.length;
      }
      if (droppable.length > 0) {
        const { error } = await sb.from("opportunities").delete()
          .in("id", droppable.map((r) => r.id));
        if (error) throw new Error(`opportunities delete failed: ${error.message}`);
        deletedCount = droppable.length;
      }
      if (staffed.length > 0) {
        // Cancel-and-report, never a silent drop: a date with a live roster is
        // closed (visible, no new signups, the roster and any earned hours
        // intact) and named in the audit trail, so an adult can tell those
        // students in person instead of the shift disappearing under them.
        // series_id is cleared as well as the status, and that detach is the
        // load-bearing half. A cancelled date that stays attached to the rule
        // is still picked up as a target by the NEXT "all occurrences" edit,
        // which re-stamps every target with the pivot's presentation — status
        // included. That would silently REOPEN a date an adult had already
        // cancelled, with its original roster still attached to it. Detaching
        // makes the cancellation permanent: the shift keeps its event_id so it
        // still appears in the plan and its roster and earned hours survive,
        // but no later edit of the rule can claim it back.
        //
        // mock.ts does the same thing at the equivalent point (`o.status =
        // "closed"; o.seriesId = null;`). These two must not drift: each
        // backend is self-consistent on its own, so a divergence here is
        // invisible to every test that exercises only one of them.
        const { error } = await sb.from("opportunities")
          .update({ status: "closed", series_id: null }).in("id", staffed.map((r) => r.id));
        if (error) throw new Error(`opportunities update failed: ${error.message}`);
        cancelled.push(...staffed.map((r) => schoolDateOf(r.starts_at)));
      }
    }

    await logAudit(sb, actor, "series.update", "series", targetSeriesId,
      `Edited "${mergedTemplate.title}" at ${scope} scope: ${kept.length} updated` +
      `${addedCount ? `, ${addedCount} added` : ""}${deletedCount ? `, ${deletedCount} removed` : ""}` +
      `${cancelled.length ? `, ${cancelled.length} kept as CLOSED because students had already signed up (${cancelled.sort().join(", ")})` : ""}`);

    const plans = await loadPlans(sb, { eventIds: [series.eventId], includeHidden: true });
    if (!plans[0]) throw new Error("event plan not found after series edit");
    return plans[0];
  },

  async updateEvent(eventId, patch, actor) {
    const sb = client();
    const dbPatch: Record<string, unknown> = {};
    if ("name" in patch) dbPatch.name = patch.name;
    if ("welcomeMessage" in patch) dbPatch.welcome_message = patch.welcomeMessage;
    if ("category" in patch) dbPatch.category = patch.category;
    if ("defaultLocation" in patch) dbPatch.default_location = patch.defaultLocation;
    if ("color" in patch) dbPatch.color = patch.color;

    const { data, error } = await sb.from("opportunity_events")
      .update(dbPatch).eq("id", eventId).select().maybeSingle();
    if (error) throw new Error(`opportunity_events update failed: ${error.message}`);
    if (!data) throw new Error("event not found");
    const after = eventFromRow(data as OpportunityEventRow);
    await logAudit(sb, actor, "event.update", "event", eventId,
      `Edited event "${after.name}": ${Object.keys(patch).join(", ") || "no-op"}`);
    return after;
  },

  async deleteEvent(eventId, actor) {
    const sb = client();
    const { data, error: readErr } = await sb.from("opportunity_events")
      .select("name").eq("id", eventId).maybeSingle();
    if (readErr) throw new Error(`opportunity_events select failed: ${readErr.message}`);
    if (!data) return;
    // 0013's cascades do the rest: event -> series and shifts, shifts ->
    // signups (0001). hours_entries.opportunity_id is `on delete set null`, so
    // hours already earned survive as unattached credit, exactly as
    // deleteOpportunity already behaves.
    const { error } = await sb.from("opportunity_events").delete().eq("id", eventId);
    if (error) throw new Error(`opportunity_events delete failed: ${error.message}`);
    await logAudit(sb, actor, "event.delete", "event", eventId,
      `Deleted event "${(data as { name: string }).name}" and every shift under it`);
  },

  async listSeries(eventId) {
    const sb = client();
    const { data, error } = await sb.from("opportunity_series").select("*")
      .eq("event_id", eventId).order("created_at", { ascending: true });
    if (error) throw new Error(`opportunity_series select failed: ${error.message}`);
    return ((data ?? []) as OpportunitySeriesRow[]).map(seriesFromRow);
  },

  async signUp({ opportunityId, studentEmail, studentName, wantsReminder }) {
    const sb = client();

    // Same eligibility gate as mock.ts, same messages: a finished event, a
    // `closed` event and a `draft`/`scheduled` one must all refuse. The UI-only
    // check in SignupButton is bypassable by calling the action directly, so
    // the two backends have to agree here or the guard is decorative.
    const gateRow = await fetchOpportunityRow(sb, opportunityId);
    if (!gateRow) throw new DataRejection(404, "That opportunity no longer exists.");
    const gate = oppFromRow(gateRow);
    if (gate.status !== "open") {
      throw new DataRejection(
        409,
        gate.status === "closed"
          ? "Signups are closed for this event."
          : "That event isn't open for signups yet.",
      );
    }
    if (new Date(gate.endsAt).getTime() <= Date.now()) {
      throw new DataRejection(409, "That event has already ended.");
    }

    await touchStudent(sb, studentEmail, studentName);

    const { data: existing, error: existingErr } = await sb
      .from("signups").select("*")
      .eq("opportunity_id", opportunityId).eq("student_email", studentEmail).eq("state", "active")
      .maybeSingle();
    if (existingErr) throw new Error(`signups lookup failed: ${existingErr.message}`);

    let signupId: string;
    if (existing) {
      signupId = (existing as SignupRow).id;
    } else {
      const { data: inserted, error: insertErr } = await sb.from("signups").insert({
        opportunity_id: opportunityId, student_email: studentEmail, student_name: studentName,
        state: "active", attended: null, wants_reminder: !!wantsReminder,
      }).select().single();
      if (insertErr) {
        // Unique violation (23505) = a concurrent request won the race and
        // already created the active signup — fall back to it, matching
        // mock.ts's idempotent "already signed up" behavior.
        if (insertErr.code === "23505") {
          const { data: winner, error: winnerErr } = await sb
            .from("signups").select("*")
            .eq("opportunity_id", opportunityId).eq("student_email", studentEmail).eq("state", "active")
            .single();
          if (winnerErr) throw new Error(`signups race-recovery failed: ${winnerErr.message}`);
          signupId = (winner as SignupRow).id;
        } else {
          throw new Error(`signups insert failed: ${insertErr.message}`);
        }
      } else {
        signupId = (inserted as SignupRow).id;
      }
    }

    const resolved = await resolveForOpportunity(sb, opportunityId);
    const r = resolved.find((x) => x.id === signupId);
    if (!r) throw new Error("signup resolution failed after write");
    if (!existing) {
      await logAudit(sb, studentEmail, "signup.create", "signup", r.id,
        `${studentName} signed up (${r.slot}${r.slot === "waitlist" ? ` #${r.position}` : ""})`);
    }
    return r;
  },

  async cancelSignup({ signupId, actor, asAdmin, reason, studentMessage }) {
    const sb = client();

    // Ownership guard, mirroring mock.ts: signup ids are guessable, so a
    // student may only cancel their own. The pre-read exists to produce a
    // clear error instead of a silent no-op; the student_email filter added to
    // the UPDATE below is what actually holds if the row changes underneath us.
    let ownerEmail: string | null = null;
    if (!asAdmin) {
      const { data: owner, error: ownerErr } = await sb
        .from("signups").select("student_email").eq("id", signupId).maybeSingle();
      if (ownerErr) throw new Error(`signups lookup failed: ${ownerErr.message}`);
      if (!owner) throw new NotFoundError(`signup ${signupId} not found`);
      ownerEmail = (owner as { student_email: string }).student_email;
      if ((ownerEmail ?? "").trim().toLowerCase() !== actor.trim().toLowerCase()) {
        throw new Error("That signup isn't yours to cancel.");
      }
    }

    let update = sb
      .from("signups")
      .update({ state: asAdmin ? "removed_admin" : "cancelled_self", state_changed_by: actor, state_reason: reason ?? null })
      .eq("id", signupId).eq("state", "active");
    // Compare against the stored address, not `actor`: the pre-read matched
    // case-insensitively, but `.eq` is exact and a case mismatch here would
    // silently no-op a legitimate self-cancel.
    if (!asAdmin && ownerEmail) update = update.eq("student_email", ownerEmail);
    const { data, error } = await update.select().single();
    if (error) {
      if (error.code === "PGRST116") {
        // No active row matched the update. A non-admin caller already had
        // its existence confirmed by the owner pre-read above, so this means
        // "already cancelled/removed" — an idempotent no-op. An admin caller
        // skipped that pre-read, so tell a genuinely unknown id (404) apart
        // from an already-cancelled one (no-op) with a follow-up check.
        if (asAdmin) {
          const { data: exists, error: existsErr } = await sb
            .from("signups").select("id").eq("id", signupId).maybeSingle();
          if (existsErr) throw new Error(`signups lookup failed: ${existsErr.message}`);
          if (!exists) throw new NotFoundError(`signup ${signupId} not found`);
        }
        return; // already cancelled/removed — idempotent no-op
      }
      throw new Error(`signups cancel failed: ${error.message}`);
    }
    const su = data as SignupRow;
    if (asAdmin && studentMessage?.trim()) {
      const { error: messageError } = await sb.from("student_messages").insert({
        student_email: su.student_email, body: studentMessage.trim(), author: actor, signup_id: su.id,
      });
      if (messageError) throw new Error(`student message insert failed: ${messageError.message}`);
    }
    await logAudit(sb, actor, asAdmin ? "signup.remove" : "signup.cancel", "signup", su.id,
      `${asAdmin ? "Removed" : "Cancelled"} ${su.student_name}${reason ? ` — ${reason}` : ""}`);
  },

  async listSignups(opportunityId) {
    return resolveForOpportunity(client(), opportunityId);
  },

  async listSignupsForStudent(studentEmail) {
    const sb = client();
    const mine = await fetchAllRows<SignupRow>("signups list failed", (from, to) => sb
      .from("signups").select("*").eq("student_email", studentEmail).eq("state", "active")
      .order("created_at", { ascending: true }).order("id", { ascending: true })
      .range(from, to));
    const oppIds = [...new Set(mine.map((r) => r.opportunity_id))];
    if (oppIds.length === 0) return [];

    // Bulk-fetch every opportunity the student is signed up for, plus every
    // active signup across all of them, in two round trips instead of two
    // per opportunity — this runs on every "/" load for a signed-in student.
    const [oppsRes, activeRows] = await Promise.all([
      sb.from("opportunities").select("*").in("id", oppIds),
      fetchActiveSignupRows(sb, oppIds),
    ]);
    if (oppsRes.error) throw new Error(`opportunities select failed: ${oppsRes.error.message}`);
    const opportunities = new Map<string, Opportunity>();
    for (const r of (oppsRes.data ?? []) as OpportunityRow[]) opportunities.set(r.id, oppFromRow(r));
    const grouped = new Map<string, SignupRow[]>();
    for (const r of activeRows) {
      const list = grouped.get(r.opportunity_id) ?? [];
      list.push(r);
      grouped.set(r.opportunity_id, list);
    }

    const results: (ResolvedSignup & { opportunity: Opportunity })[] = [];
    for (const oppId of oppIds) {
      const opportunity = opportunities.get(oppId);
      if (!opportunity) continue;
      const resolved = resolveRows(grouped.get(oppId) ?? [], opportunity.capacity);
      for (const r of resolved) {
        if (r.studentEmail === studentEmail) results.push({ ...r, opportunity });
      }
    }
    return results;
  },

  async getSignup(signupId) {
    const sb = client();
    const { data, error } = await sb.from("signups").select("*").eq("id", signupId).maybeSingle();
    if (error) throw new Error(`signups select failed: ${error.message}`);
    return data ? signupFromRow(data as SignupRow) : null;
  },

  async setAttendance({ signupId, attended, actor }) {
    const sb = client();
    const { data: suData, error: suErr } = await sb.from("signups").select("*").eq("id", signupId).maybeSingle();
    if (suErr) throw new Error(`signups select failed: ${suErr.message}`);
    if (!suData) throw new NotFoundError(`signup ${signupId} not found`);
    const su = suData as SignupRow;

    // Waitlist guard, mirroring mock.ts: a waitlisted student never worked the
    // shift, so awarding hours is always a mistake. Un-ticking stays allowed at
    // any slot so a past mis-award can still be undone (signups-view.tsx keeps
    // an already-ticked waitlist checkbox clickable for exactly that reason).
    if (attended && su.opportunity_id) {
      const resolved = await resolveForOpportunity(sb, su.opportunity_id);
      if (resolved.find((x) => x.id === signupId)?.slot === "waitlist") {
        throw new Error("That student is on the waitlist — move them into a confirmed spot before marking attendance.");
      }
    }

    const { error: updErr } = await sb.from("signups").update({ attended }).eq("id", signupId);
    if (updErr) throw new Error(`signups attendance update failed: ${updErr.message}`);

    const oppRow = su.opportunity_id ? await fetchOpportunityRow(sb, su.opportunity_id) : null;
    const opportunity = oppRow ? oppFromRow(oppRow) : null;

    // Double-award guard. The signup_id lookup is the existing guard and is
    // kept exactly as it was; two things are added around it.
    //
    // (1) `.maybeSingle()` used to be the read, which THROWS the moment two
    //     rows already exist for one signup — so the one situation the guard
    //     is for was also the one it could not report. It is now a plain
    //     select, and "any row exists" is the check.
    // (2) Read-then-insert is not atomic on its own: two admins ticking the
    //     same box at once can both see zero rows. Migration 0014 closes that
    //     for good with a partial unique index on signup_id, and the insert
    //     below treats its unique violation as success. The re-read/dedupe
    //     after the insert is the fallback for a database that has this code
    //     but not yet 0014 — migrations here are applied by hand, so that
    //     combination genuinely occurs during a deploy.
    const { data: existingRows, error: hoursErr } = await sb
      .from("hours_entries").select("id, created_at").eq("signup_id", signupId)
      .order("created_at", { ascending: true });
    if (hoursErr) throw new Error(`hours_entries lookup failed: ${hoursErr.message}`);
    const existingHours = (existingRows ?? []) as { id: string; created_at: string }[];

    // hoursValue is the base credit and bonusHours is ADDITIVE on top of it —
    // never a replacement rate. The entry stores the total; the audit row
    // below is what records which half came from where.
    const base = opportunity?.hoursValue ?? 0;
    const bonus = opportunity?.bonusHours ?? 0;
    const total = base + bonus;

    if (attended && existingHours.length === 0 && opportunity) {
      const { error: insErr } = await sb.from("hours_entries").insert({
        student_email: su.student_email, student_name: su.student_name,
        signup_id: signupId, opportunity_id: opportunity.id, opportunity_title: opportunity.title,
        hours: total, source: "attendance", created_by: actor,
        note: bonus > 0 ? `${base}h base + ${bonus}h bonus` : null,
      });
      // 23505 is Postgres' unique_violation. Once migration 0014's partial
      // unique index on signup_id is applied, that is exactly what the LOSING
      // side of a concurrent double-confirm gets — and it means the database
      // did its job: one award exists. Reporting it as a failure would show
      // Mr. Pham an error for an operation that ended in the correct state, and
      // would tempt him to click again. So it is success, not an error.
      if (insErr && (insErr as { code?: string }).code !== "23505") {
        throw new Error(`hours_entries insert failed: ${insErr.message}`);
      }

      // Race repair, per (2) above. Still here on purpose even though 0014
      // makes it unreachable: this project applies migrations BY HAND through
      // the Supabase SQL editor (docs/data-backend.md), so there is a real
      // window where this code is deployed and 0014 is not yet applied. Until
      // it is, this is the only thing keeping a lost race from double-awarding.
      // Keep the earliest entry, drop anything else.
      const { data: afterRows, error: afterErr } = await sb
        .from("hours_entries").select("id, created_at").eq("signup_id", signupId)
        .order("created_at", { ascending: true });
      if (afterErr) throw new Error(`hours_entries lookup failed: ${afterErr.message}`);
      const all = (afterRows ?? []) as { id: string; created_at: string }[];
      if (all.length > 1) {
        const extras = all.slice(1).map((r) => r.id);
        const { error: dedupeErr } = await sb.from("hours_entries").delete().in("id", extras);
        if (dedupeErr) throw new Error(`hours_entries dedupe failed: ${dedupeErr.message}`);
        await logAudit(sb, actor, "hours.dedupe", "signup", signupId,
          `Removed ${extras.length} duplicate attendance award(s) for ${su.student_name}`);
      }
    } else if (!attended && existingHours.length > 0) {
      const { error: delErr } = await sb.from("hours_entries").delete().eq("signup_id", signupId);
      if (delErr) throw new Error(`hours_entries delete failed: ${delErr.message}`);
    }

    await logAudit(sb, actor, "signup.attendance", "signup", signupId,
      `${su.student_name}: ${attended
        ? `attended (+${total}h = ${base}h base + ${bonus}h bonus)`
        : "marked not attended"}`);
  },

  async listStudents(): Promise<StudentSummary[]> {
    const sb = client();
    const [su, hoursRows, st, accountRows] = await Promise.all([
      sb.from("signups").select("student_email, student_name"),
      fetchAllRows<{ student_email: string; student_name: string; hours: string | number; created_at: string }>(
        "hours_entries list failed",
        (from, to) => sb.from("hours_entries")
          .select("student_email, student_name, hours, created_at")
          .order("created_at", { ascending: true }).order("id", { ascending: true })
          .range(from, to),
      ),
      sb.from("students").select("email, name, grade_level, student_id, asb_period, officer_scope, officer_role"),
      loadAccountStatusRows(sb),
    ]);
    if (su.error) throw new Error(`signups list failed: ${su.error.message}`);
    if (st.error) throw new Error(`students list failed: ${st.error.message}`);
    const statuses = new Map<string, AccountStatus>();
    for (const r of accountRows) statuses.set(r.email, r.status ?? "active");
    const known = new Map<string, string>();
    for (const r of su.data ?? []) known.set(r.student_email, r.student_name);
    for (const r of hoursRows) known.set(r.student_email, r.student_name);
    // A freshly registered student with no signups/hours yet is still known
    // via their students row (touchStudent runs at registration) — without
    // this they'd be invisible until their first shift.
    // The roster directory is the authoritative person record. Historical
    // imported hours may have used an email in student_name; do not let that
    // leak onto the public leaderboard when the roster has a real name.
    for (const r of st.data ?? []) {
      const profile = r as StudentProfileRow;
      known.set(profile.email, profile.name?.trim() || known.get(profile.email) || profile.email);
    }
    const now = Date.now();
    const totals = new Map<string, number>();
    // A scheduled-but-not-worked row (a future created_at) can't rank a
    // student — see isEarned in derive.ts.
    for (const r of hoursRows) {
      if (!isEarned(r.created_at, now)) continue;
      totals.set(r.student_email, (totals.get(r.student_email) ?? 0) + Number(r.hours));
    }
    const profiles = new Map<string, StudentProfileRow>();
    for (const r of st.data ?? []) profiles.set(r.email, r as StudentProfileRow);
    return [...known.entries()]
      .map(([email, name]) => {
        const row = profiles.get(email);
        return {
          email, name,
          totalHours: totals.get(email) ?? 0,
          gradeLevel: row ? toGradeLevel(row.grade_level) : null,
          studentId: row?.student_id ?? null,
          asbPeriod: row?.asb_period ?? null,
          officerScope: (row?.officer_scope as OfficerScope | undefined) ?? "none",
          officerRole: (row?.officer_role as OfficerRole | null | undefined) ?? null,
          accountStatus: (statuses.get(email) ?? "none") as StudentSummary["accountStatus"],
        };
      })
      .sort((a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name));
  },

  async getStudentProfile(email) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { data, error } = await sb
      .from("students")
      .select("email, grade_level, student_id, asb_period, officer_scope, officer_role")
      .eq("email", normalized).maybeSingle();
    if (error) throw new Error(`students select failed: ${error.message}`);
    if (!data) return null;
    const row = data as StudentProfileRow;
    return {
      email: row.email, gradeLevel: toGradeLevel(row.grade_level), studentId: row.student_id ?? null,
      asbPeriod: row.asb_period ?? null, officerScope: (row.officer_scope as OfficerScope) ?? "none",
      officerRole: (row.officer_role as OfficerRole | null) ?? null,
    };
  },

  async setStudentProfile({ email, name, gradeLevel, studentId, asbPeriod, officerScope, officerRole, actor }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const resolvedRole = officerScope === "none" ? null : officerRole;
    const { error } = await sb.from("students").upsert({
      email: normalized, name, grade_level: gradeLevel, student_id: studentId,
      asb_period: asbPeriod, officer_scope: officerScope, officer_role: resolvedRole,
    }, { onConflict: "email" });
    if (error) throw new Error(`students profile upsert failed: ${error.message}`);
    const officerNote = officerScope === "none" ? "" : ` · ${officerScope === "class" ? "class" : "exec board"} ${resolvedRole}`;
    await logAudit(sb, actor, "student.profile", "student", normalized,
      `${name}: grade ${gradeLevel ?? "—"}, ID ${studentId ?? "—"}, ${asbPeriod ?? "no period on file"}${officerNote}`);
  },

  async setStudentGrade({ email, name, gradeLevel, actor }) {
    const sb = client();
    const { error } = await sb
      .from("students")
      .upsert({ email, name, grade_level: gradeLevel }, { onConflict: "email" });
    if (error) throw new Error(`students grade upsert failed: ${error.message}`);
    await logAudit(sb, actor, "student.grade", "student", email,
      `${name}: ${gradeLevel ? `grade ${gradeLevel}` : "grade cleared"}`);
  },
  async getHours(studentEmail) {
    const sb = client();
    const rows = await fetchAllRows<HoursRow>("hours_entries list failed", (from, to) => sb
      .from("hours_entries").select("*").eq("student_email", studentEmail)
      .order("created_at", { ascending: false }).order("id", { ascending: true })
      .range(from, to));
    // "Hours earned" (the label this feeds on /me and /admin/hours) excludes
    // anything dated after today — see isEarned in derive.ts.
    const entries = earnedEntries(rows.map(hoursFromRow), Date.now());
    return { entries, total: entries.reduce((t, h) => t + h.hours, 0) };
  },

  async getHoursForEmails(emails) {
    // Bulk equivalent of getHours() above, for callers that need every
    // roster member's hours at once (e.g. /admin/hours on a 163-person
    // roster) — one query instead of one per student. Same earned-entries
    // filtering as getHours, applied per email after grouping in memory.
    if (emails.length === 0) return new Map();
    const sb = client();
    const rows = await fetchAllRows<HoursRow>("hours_entries list failed", (from, to) => sb
      .from("hours_entries").select("*").in("student_email", emails)
      .order("created_at", { ascending: false }).order("id", { ascending: true })
      .range(from, to));
    const now = Date.now();
    const byEmail = new Map<string, HoursEntry[]>();
    for (const r of rows) {
      const entry = hoursFromRow(r);
      if (!isEarned(entry.createdAt, now)) continue;
      const list = byEmail.get(entry.studentEmail) ?? [];
      list.push(entry);
      byEmail.set(entry.studentEmail, list);
    }
    const result = new Map<string, { entries: HoursEntry[]; total: number }>();
    for (const email of emails) {
      const entries = byEmail.get(email) ?? [];
      result.set(email, { entries, total: entries.reduce((t, h) => t + h.hours, 0) });
    }
    return result;
  },

  async getHoursReport({ start, end }) {
    const sb = client();
    const rows = await fetchAllRows<HoursRow>("hours_entries report failed", (from, to) => sb
      .from("hours_entries").select("*")
      .gte("created_at", start).lte("created_at", end)
      .order("created_at", { ascending: false }).order("id", { ascending: true })
      .range(from, to));
    const entries = rows.map(hoursFromRow);
    const byStudent = new Map<string, { email: string; name: string; entries: HoursEntry[]; total: number }>();
    for (const h of entries) {
      const bucket = byStudent.get(h.studentEmail) ?? { email: h.studentEmail, name: h.studentName, entries: [], total: 0 };
      bucket.entries.push(h);
      bucket.total += h.hours;
      byStudent.set(h.studentEmail, bucket);
    }
    const students = [...byStudent.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    return { students, windowTotal: students.reduce((t, st) => t + st.total, 0) };
  },

  async adjustHours({ studentEmail, studentName, hours, note, actor, source }) {
    // A sane bound, independent of whatever the caller already checked
    // (actions.ts/admin-hours only reject zero/NaN): hours_entries.hours is
    // numeric(6,2), capped at 9999.99, so a typo like 50000 (meant to be 5.0)
    // would otherwise 500 here with an opaque numeric-overflow message. 999
    // is comfortably under that ceiling and far past any real volunteer-hours
    // correction. Mirrored in mock.ts's adjustHours and enforced again in
    // Postgres itself via the CHECK constraint in migration 0015, so no other
    // write path can hand the column a bad value either.
    if (Math.abs(hours) > 999) {
      throw new Error("Hours adjustment must be between -999 and 999.");
    }
    const sb = client();
    await touchStudent(sb, studentEmail, studentName);
    const { data, error } = await sb.from("hours_entries").insert({
      student_email: studentEmail, student_name: studentName, hours,
      note: note ?? null, source: source ?? "admin_manual", created_by: actor,
    }).select().single();
    if (error) throw new Error(`hours_entries insert failed: ${error.message}`);
    const entry = hoursFromRow(data as HoursRow);
    await logAudit(sb, actor, "hours.adjust", "hours", entry.id, `${hours >= 0 ? "+" : ""}${hours}h for ${studentName}${note ? ` — ${note}` : ""}`);
    return entry;
  },

  async leaderboard(): Promise<Leaderboard> {
    // Ranking rules live in derive.ts so mock and Supabase can never drift on
    // who counts as a student or how a class average is computed.
    return buildLeaderboard(await supabaseDb.listStudents());
  },

  async createHoursRequest({ studentEmail, studentName, hours, justification, voucherNote }) {
    const sb = client();
    await touchStudent(sb, studentEmail, studentName);
    const { data, error } = await sb.from("hours_requests").insert({
      student_email: studentEmail, student_name: studentName, hours,
      justification, voucher_note: voucherNote ?? null, status: "pending",
    }).select().single();
    if (error) throw new Error(`hours_requests insert failed: ${error.message}`);
    const req = hoursRequestFromRow(data as HoursRequestRow);
    await logAudit(sb, studentEmail, "hours_request.create", "hours_request", req.id,
      `${studentName} requested ${hours}h — ${justification}`);
    return req;
  },

  async listHoursRequests(opts) {
    const sb = client();
    let q = sb.from("hours_requests").select("*");
    if (opts?.status) q = q.eq("status", opts.status);
    const { data, error } = await q.order("created_at", { ascending: false });
    if (error) throw new Error(`hours_requests list failed: ${error.message}`);
    return (data ?? []).map((r) => hoursRequestFromRow(r as HoursRequestRow));
  },

  async resolveHoursRequest({ requestId, decision, actor }) {
    const sb = client();
    // Claim the pending row atomically: the WHERE clause only matches a row
    // still "pending", so a concurrent double-resolve loses the race here
    // and gets back no row — adjustHours never runs twice for one request.
    const { data, error } = await sb.from("hours_requests")
      .update({ status: decision, resolved_at: new Date().toISOString(), resolved_by: actor })
      .eq("id", requestId).eq("status", "pending")
      .select().maybeSingle();
    if (error) throw new Error(`hours_requests update failed: ${error.message}`);
    // already resolved (or missing) — no-op, matching mock's idempotence
    if (!data) return { awardedHoursEntryId: null };
    const req = hoursRequestFromRow(data as HoursRequestRow);
    let awardedHoursEntryId: string | null = null;
    if (decision === "approved") {
      const entry = await supabaseDb.adjustHours({
        studentEmail: req.studentEmail, studentName: req.studentName,
        hours: req.hours, note: req.justification, actor,
      });
      awardedHoursEntryId = entry.id;
    }
    await logAudit(sb, actor, decision === "approved" ? "hours_request.approve" : "hours_request.deny",
      "hours_request", req.id,
      `${decision === "approved" ? "Approved" : "Denied"} ${req.hours}h request from ${req.studentName}${req.voucherNote ? ` (voucher: ${req.voucherNote})` : ""}`);
    return { awardedHoursEntryId };
  },

  async submitClubForm(input) {
    const sb = client();
    const { data, error } = await sb.from("club_submissions").insert({
      club_name: input.clubName, category: input.category, advisor1: input.advisor1, advisor2: input.advisor2 ?? null,
      president_name: input.presidentName, president_phone: input.presidentPhone,
      president_email: input.presidentEmail, club_email: input.clubEmail ?? null,
      social_handle: input.socialHandle ?? null, meeting_schedule: input.meetingSchedule,
      meeting_location: input.meetingLocation, submitted_by: input.submittedBy,
      school_year: input.schoolYear, review_status: "pending",
    }).select().single();
    if (error) {
      // Unique violation (23505) = the club_submissions_school_year_club_name
      // index (migration 0006) already has a row for this school_year +
      // lower(club_name) — the real guard behind the JS-level "did you mean
      // to update?" check in actions.ts, which only reads-then-checks and
      // can't by itself stop two concurrent submissions of the same new club
      // from both passing.
      if (error.code === "23505") {
        throw new Error(`"${input.clubName}" has already been filed for ${input.schoolYear}.`);
      }
      throw new Error(`club_submissions insert failed: ${error.message}`);
    }
    const c = clubFromRow(data as ClubRow);
    await logAudit(sb, input.submittedBy, "club.submit", "club", c.id, `Club form filed: ${c.clubName}`);
    return c;
  },

  async listClubForms() {
    const sb = client();
    const { data, error } = await sb.from("club_submissions").select("*").order("club_name", { ascending: true });
    if (error) throw new Error(`club_submissions list failed: ${error.message}`);
    return (data ?? []).map((r) => clubFromRow(r as ClubRow));
  },

  async listClubsPublic() {
    const sb = client();
    // P0: an unmoderated ("pending") or deferred submission must never reach
    // the public page — only what Mr. Pham has actually approved.
    const { data, error } = await sb
      .from("club_submissions")
      .select("id, club_name, category, advisor1, advisor2, president_name, social_handle, meeting_schedule, meeting_location, school_year")
      .eq("review_status", "approved")
      .order("club_name", { ascending: true });
    if (error) throw new Error(`club_submissions public list failed: ${error.message}`);
    return (data ?? []).map((r) => safeClubFromRow(r as SafeClubRow));
  },

  async listAnnouncements(opts) {
    const sb = client();
    let q = sb.from("announcements").select("*");
    if (opts?.activeOnly) {
      // Pacific calendar date, not UTC — see pacificToday's doc comment in
      // mock.ts. UTC rolls to tomorrow 7-8 hours before the Pacific day
      // ends, which was expiring announcements a day early every evening.
      q = q.or(`active_until.is.null,active_until.gte.${pacificToday()}`);
    }
    const { data, error } = await q.order("created_at", { ascending: false });
    if (error) throw new Error(`announcements list failed: ${error.message}`);
    return (data ?? []).map((r) => announcementFromRow(r as AnnouncementRow));
  },

  async createAnnouncement({ body, activeUntil, createdBy, kind }) {
    const sb = client();
    const { data, error } = await sb.from("announcements")
      .insert({ body: body.trim(), active_until: activeUntil ?? null, created_by: createdBy, kind: kind ?? "info" })
      .select().single();
    if (error) throw new Error(`announcements insert failed: ${error.message}`);
    const a = announcementFromRow(data as AnnouncementRow);
    await logAudit(sb, createdBy, "announcement.create", "announcement", a.id, `Posted: ${a.body}`);
    return a;
  },

  async deleteAnnouncement(id, actor) {
    const sb = client();
    const { data, error } = await sb.from("announcements").delete().eq("id", id).select().maybeSingle();
    if (error) throw new Error(`announcements delete failed: ${error.message}`);
    if (!data) throw new NotFoundError(`announcement ${id} not found`);
    await logAudit(sb, actor, "announcement.delete", "announcement", id,
      `Removed: ${(data as AnnouncementRow).body}`);
  },

  async listStudentMessages(studentEmail) {
    const sb = client();
    const { data, error } = await sb.from("student_messages").select("*")
      .eq("student_email", studentEmail.trim().toLowerCase()).order("created_at", { ascending: false });
    if (error) throw new Error(`student_messages list failed: ${error.message}`);
    return (data ?? []).map((row) => studentMessageFromRow(row as StudentMessageRow));
  },

  async sendStudentMessage({ studentEmail, body, author, signupId }) {
    const sb = client();
    const { data, error } = await sb.from("student_messages").insert({
      student_email: studentEmail.trim().toLowerCase(), body: body.trim(), author, signup_id: signupId ?? null,
    }).select().single();
    if (error) throw new Error(`student message insert failed: ${error.message}`);
    const message = studentMessageFromRow(data as StudentMessageRow);
    await logAudit(sb, author, "student.message", "student", message.studentEmail,
      `Sent note to ${message.studentEmail}`);
    return message;
  },

  async listTriageCards(): Promise<TriageCard[]> {
    const sb = client();
    // Start every independent supporting read while the opportunity list is
    // loading. Signups wait for those opportunity ids so an empty queue skips
    // the table entirely and a populated queue never over-fetches unrelated
    // rows; the scoped read still paginates past PostgREST's 1,000-row cap.
    const independentReads = startTriageIndependentReads(sb);
    const opportunities = (await supabaseDb.listOpportunities({ includeHidden: true })) as Opportunity[];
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
    const [clubs, { classStandings }, decided, snoozed, pendingRequests] = await Promise.all([
      independentReads.clubs,
      independentReads.leaderboard,
      independentReads.decided,
      independentReads.snoozed,
      independentReads.pendingRequests,
    ]);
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
    const requestCards: TriageCard[] = pendingRequests.map((r) => ({
      id: `hoursreq:${r.id}`,
      kind: "hours_request",
      question: `${r.studentName} requests +${r.hours}h — ${r.justification}`,
      context: r.voucherNote ? `Voucher: ${r.voucherNote}` : "No voucher note provided.",
      meta: `+${r.hours}h`,
      yesLabel: "Approve",
      noLabel: "Deny",
    }));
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
    await sb.from("triage_snoozes").delete().eq("card_id", cardId);
    const yes = decision === "yes";

    if (cardId.startsWith("hoursreq:")) {
      const requestId = cardId.slice("hoursreq:".length);
      const { data, error } = await sb.from("hours_requests").select("*").eq("id", requestId).maybeSingle();
      if (error) throw new Error(`hours_requests select failed: ${error.message}`);
      if (!data || (data as HoursRequestRow).status !== "pending") {
        return { ok: false, message: "That request is gone." };
      }
      const req = hoursRequestFromRow(data as HoursRequestRow);
      const { awardedHoursEntryId } = await supabaseDb.resolveHoursRequest({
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
      const { data, error } = await sb.from("signups").select("student_name").eq("id", signupId).maybeSingle();
      if (error) throw new Error(`signups select failed: ${error.message}`);
      if (!data) return { ok: false, message: "That signup is gone." };
      await supabaseDb.setAttendance({ signupId, attended: yes, actor });
      const message = `${(data as { student_name: string }).student_name} ${yes ? "marked present" : "marked absent"}`;
      const historyId = await insertTriageHistory(sb, session, cardId, decision, message, actor, { kind: "attendance", signupId });
      return { ok: true, message, historyId };
    }

    if (cardId.startsWith("staff:")) {
      const oppId = cardId.slice(6);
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
    const { data, error } = await sb.from("triage_history").select("*").order("at", { ascending: false });
    if (error) throw new Error(`triage_history list failed: ${error.message}`);
    const today = schoolDateOf(new Date());
    return (data ?? [])
      .filter((r) => schoolDateOf((r as TriageHistoryRow).at) === today)
      .map((r) => triageHistoryEntryFromRow(r as TriageHistoryRow));
  },

  async undoTriageDecision({ historyId, actor }) {
    const sb = client();
    const { data, error } = await sb.from("triage_history").select("*").eq("id", historyId).maybeSingle();
    if (error) throw new Error(`triage_history select failed: ${error.message}`);
    if (!data) return { ok: false, message: "That decision is gone." };
    return revertOneTriageEntry(sb, data as TriageHistoryRow, actor);
  },

  async undoTriageFrom({ historyId, actor }) {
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

  async listAudit(limit = 100) {
    const sb = client();
    const { data, error } = await sb.from("audit_log").select("*").order("at", { ascending: false }).limit(limit);
    if (error) throw new Error(`audit_log list failed: ${error.message}`);
    return (data ?? []).map((r) => auditFromRow(r as AuditRow));
  },

  async listTasks() {
    const { data, error } = await client().from("asb_tasks").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(`asb_tasks list failed: ${error.message}`);
    return (data ?? []).map((row) => taskFromRow(row as TaskRow));
  },
  async createTask(input) {
    const sb = client();
    const { data, error } = await sb.from("asb_tasks").insert({
      title: input.title, stage: input.stage, event: input.event, assignee: input.assignee, created_by: input.createdBy,
    }).select().single();
    if (error) throw new Error(`asb_tasks insert failed: ${error.message}`);
    const task = taskFromRow(data as TaskRow);
    await logAudit(sb, input.createdBy, "task.create", "task", task.id, `Assigned "${task.title}"${task.assignee ? ` to ${task.assignee}` : ""}`);
    return task;
  },
  async updateTaskStage(id, stage, actor) {
    const sb = client();
    const { data, error } = await sb.from("asb_tasks").update({ stage }).eq("id", id).select().single();
    if (error) {
      if (error.code === "PGRST116") throw new NotFoundError(`task ${id} not found`);
      throw new Error(`asb_tasks update failed: ${error.message}`);
    }
    const task = taskFromRow(data as TaskRow);
    await logAudit(sb, actor, "task.stage", "task", task.id, `Moved "${task.title}" to ${stage.replace("_", " ")}`);
    return task;
  },
  async listMessages(channel) {
    let query = client().from("asb_messages").select("*");
    if (channel) query = query.eq("channel", channel);
    const { data, error } = await query.order("created_at", { ascending: true });
    if (error) throw new Error(`asb_messages list failed: ${error.message}`);
    return (data ?? []).map((row) => messageFromRow(row as MessageRow));
  },
  async sendMessage(input) {
    const sb = client();
    const { data, error } = await sb.from("asb_messages").insert({
      channel: input.channel, body: input.body, author: input.author,
    }).select().single();
    if (error) throw new Error(`asb_messages insert failed: ${error.message}`);
    const message = messageFromRow(data as MessageRow);
    await logAudit(sb, input.author, "message.send", "message", message.id, `Message sent to ${message.channel}`);
    return message;
  },
  async listPaperwork() {
    const { data, error } = await client().from("paperwork_items").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(`paperwork_items list failed: ${error.message}`);
    return (data ?? []).map((row) => paperworkFromRow(row as PaperworkRow));
  },
  async createPaperwork(input) {
    const sb = client();
    const { data, error } = await sb.from("paperwork_items").insert({
      title: input.title, type: input.type, state: input.state, created_by: input.createdBy,
    }).select().single();
    if (error) throw new Error(`paperwork_items insert failed: ${error.message}`);
    const item = paperworkFromRow(data as PaperworkRow);
    await logAudit(sb, input.createdBy, "paperwork.create", "paperwork", item.id, `Filed ${item.type}: "${item.title}"`);
    return item;
  },
  async updatePaperworkState(id, state, actor) {
    const sb = client();
    const { data, error } = await sb.from("paperwork_items").update({ state }).eq("id", id).select().single();
    if (error) {
      if (error.code === "PGRST116") throw new NotFoundError(`paperwork item ${id} not found`);
      throw new Error(`paperwork_items update failed: ${error.message}`);
    }
    const item = paperworkFromRow(data as PaperworkRow);
    await logAudit(sb, actor, "paperwork.state", "paperwork", item.id, `Moved "${item.title}" to ${state.replaceAll("_", " ")}`);
    return item;
  },

  // ---------------------------------------------------------------------
  // Real roster import (src/lib/data/seed/roster.ts) — manually triggered
  // from /admin/import, never automatic. `students` doubles as the generic
  // people directory (see touchStudent above — every account, student or
  // staff, gets a row there), so upserting email+name for both SEED_STUDENTS
  // and SEED_STAFF is enough to make everyone show up without inventing
  // grade/studentId data. Historical hours upsert on historical_import_key
  // (migration 0010), so a second run of this same import updates nothing.
  //
  // Batched, not one row per round trip: SEED_STUDENTS + SEED_STAFF +
  // SEED_HOURS together are ~1,180 rows, and the original version did one
  // `.insert`/`.upsert` per row sequentially — 1,180 awaited round trips to
  // run one import. PostgREST accepts an array in a single `.upsert()` call,
  // so this chunks into batches of 300 instead (comfortably under any
  // request-size/statement limit) and does a handful of round trips total.
  // A batch failure throws and aborts the rest of the import, same fail-fast
  // behavior as the original per-row loop (which also threw on the first
  // error and stopped) — no partial-failure handling changed.
  // ---------------------------------------------------------------------
  async importRoster(actor) {
    const sb = client();
    let studentsImported = 0, studentsSkipped = 0;
    let staffImported = 0, staffSkipped = 0;
    let hoursImported = 0, hoursSkipped = 0;

    const allEmails = [...SEED_STUDENTS, ...SEED_STAFF].map(([email]) => email.trim().toLowerCase());
    const { data: existingRows, error: existingErr } = await sb
      .from("students").select("email").in("email", allEmails);
    if (existingErr) throw new Error(`students select failed: ${existingErr.message}`);
    const alreadyKnown = new Set((existingRows ?? []).map((r) => (r as { email: string }).email));

    for (const [rawEmail] of SEED_STUDENTS) {
      if (alreadyKnown.has(rawEmail.trim().toLowerCase())) studentsSkipped++; else studentsImported++;
    }
    for (const [rawEmail] of SEED_STAFF) {
      if (alreadyKnown.has(rawEmail.trim().toLowerCase())) staffSkipped++; else staffImported++;
    }

    // SEED_STUDENTS and SEED_STAFF have no overlapping or duplicate emails
    // (verified against the current roster data), so a single upsert per
    // batch never targets the same conflict key twice — Postgres rejects an
    // upsert that would.
    const directoryRows = [...SEED_STUDENTS, ...SEED_STAFF].map(([rawEmail, name]) => ({
      email: rawEmail.trim().toLowerCase(), name,
    }));
    for (const batch of chunk(directoryRows, 300)) {
      // Same best-effort contract as touchStudent above: a directory-sync
      // hiccup must not block the historical-hours import below.
      try {
        const { error } = await sb.from("students").upsert(batch, { onConflict: "email" });
        if (error) throw error;
      } catch {
        // non-critical
      }
    }

    const hoursRows = SEED_HOURS.map(([rawEmail, name, hours, activityTitle, isoDate], index) => ({
      student_email: rawEmail.trim().toLowerCase(), student_name: name, hours,
      opportunity_title: activityTitle, source: "admin_manual" as const, note: null,
      created_by: actor, created_at: new Date(isoDate).toISOString(),
      historical: true, historical_import_key: `hist_${index.toString(36).padStart(4, "0")}`,
    }));
    for (const batch of chunk(hoursRows, 300)) {
      const { data, error } = await sb.from("hours_entries")
        .upsert(batch, { onConflict: "historical_import_key", ignoreDuplicates: true })
        .select();
      if (error) throw new Error(`hours_entries historical upsert failed: ${error.message}`);
      // ignoreDuplicates means a skipped row is simply absent from the
      // returned array, not an error — same idempotency signal as before,
      // now counted per batch instead of per row.
      const inserted = data?.length ?? 0;
      hoursImported += inserted;
      hoursSkipped += batch.length - inserted;
    }

    await logAudit(sb, actor, "roster.import", "roster", "district-export-2026-08",
      `Imported ${studentsImported} students, ${staffImported} staff, ${hoursImported} historical hours entries ` +
      `(skipped ${studentsSkipped + staffSkipped} already-known people, ${hoursSkipped} already-imported hours rows)`);

    return { studentsImported, studentsSkipped, staffImported, staffSkipped, hoursImported, hoursSkipped };
  },
};
