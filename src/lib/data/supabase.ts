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
  Account, Announcement, AsbMessage, AsbTask, AuditEvent, ClubReviewStatus, ClubSubmission,
  HoursEntry, HoursRequest, Leaderboard, MessageChannel, OfficerRole, OfficerScope,
  Opportunity, OpportunityStatus, OpportunityWithCounts, PaperworkItem, PaperworkState,
  ResolvedSignup, Role, SafeClub, SignupState, StudentSummary, TaskStage, TriageCard,
} from "../types";
import type { DataAPI } from "./index";
import { buildLeaderboard, buildTriageCards, earnedEntries, isEarned } from "./derive";
import { toGradeLevel } from "../students";
import { SEED_STAFF, SEED_STUDENTS, SEED_HOURS } from "./seed/roster";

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

// ---------------------------------------------------------------------------
// Row <-> domain type mapping (snake_case DB columns -> camelCase types)
// ---------------------------------------------------------------------------

interface AccountRow {
  email: string; name: string; password_hash: string; role: Role | null;
  created_at: string; updated_at: string;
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
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

interface OpportunityRow {
  id: string; title: string; description: string; location: string; category: string | null;
  starts_at: string; ends_at: string; capacity: number; hours_value: string | number;
  color: string; image_url: string | null; status: OpportunityStatus;
  publish_at: string | null; created_by: string; created_at: string;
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

interface TaskRow {
  id: string; title: string; stage: TaskStage; event: string | null; assignee: string | null;
  created_by: string; created_at: string;
}

interface MessageRow {
  id: string; channel: MessageChannel; body: string; author: string; created_at: string;
}

interface PaperworkRow {
  id: string; title: string; type: string; state: PaperworkState; drive_url: string | null;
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
  return { id: r.id, title: r.title, type: r.type, state: r.state, driveUrl: r.drive_url, createdBy: r.created_by, createdAt: r.created_at };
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

async function fetchActiveSignupRows(sb: SupabaseClient, opportunityId: string): Promise<SignupRow[]> {
  const { data, error } = await sb
    .from("signups").select("*")
    .eq("opportunity_id", opportunityId).eq("state", "active")
    .order("created_at", { ascending: true });
  if (error) throw new Error(`signups select failed: ${error.message}`);
  return (data ?? []) as SignupRow[];
}

async function resolveForOpportunity(sb: SupabaseClient, opportunityId: string): Promise<ResolvedSignup[]> {
  const oppRow = await fetchOpportunityRow(sb, opportunityId);
  const rows = await fetchActiveSignupRows(sb, opportunityId);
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

/** Best-effort directory sync — never blocks the primary write it's attached to. */
async function touchStudent(sb: SupabaseClient, email: string, name: string): Promise<void> {
  try {
    await sb.from("students").upsert({ email, name }, { onConflict: "email" });
  } catch {
    // non-critical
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
    const { data, error } = await sb.from("accounts")
      .update({ password_hash: passwordHash, updated_at: new Date().toISOString() })
      .eq("email", normalized).select().maybeSingle();
    if (error) throw new Error(`accounts update failed: ${error.message}`);
    if (!data) throw new Error("No account found for that email.");
    await logAudit(sb, actor, "account.password_reset", "account", normalized, `Password reset for ${(data as AccountRow).name}`);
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
    const ids = opps.map((o) => o.id);
    const { data: signupRows, error: signupsErr } = await sb
      .from("signups").select("opportunity_id")
      .in("opportunity_id", ids).eq("state", "active");
    if (signupsErr) throw new Error(`signups count failed: ${signupsErr.message}`);
    const activeCounts = new Map<string, number>();
    for (const r of (signupRows ?? []) as { opportunity_id: string }[]) {
      activeCounts.set(r.opportunity_id, (activeCounts.get(r.opportunity_id) ?? 0) + 1);
    }
    return opps.map((o) => {
      const active = activeCounts.get(o.id) ?? 0;
      const confirmedCount = Math.min(active, o.capacity);
      return { ...o, confirmedCount, waitlistCount: active - confirmedCount, spotsLeft: Math.max(0, o.capacity - confirmedCount) };
    });
  },

  async getOpportunity(id) {
    const sb = client();
    const row = await fetchOpportunityRow(sb, id);
    if (!row) return null;
    return withCounts(sb, oppFromRow(row));
  },

  async createOpportunity(input) {
    const sb = client();
    const { data, error } = await sb.from("opportunities").insert({
      title: input.title, description: input.description, location: input.location,
      category: input.category ?? "", starts_at: input.startsAt, ends_at: input.endsAt, capacity: input.capacity,
      hours_value: input.hoursValue, color: input.color, image_url: input.imageUrl ?? null,
      status: input.status, publish_at: input.publishAt ?? null, created_by: input.createdBy,
    }).select().single();
    if (error) throw new Error(`opportunities insert failed: ${error.message}`);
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
    if (!row) return;
    const { error } = await sb.from("opportunities").delete().eq("id", id);
    if (error) throw new Error(`opportunities delete failed: ${error.message}`);
    await logAudit(sb, actor, "opportunity.delete", "opportunity", id, `Deleted "${row.title}"`);
  },

  async signUp({ opportunityId, studentEmail, studentName, wantsReminder }) {
    const sb = client();

    // Same eligibility gate as mock.ts, same messages: a finished event, a
    // `closed` event and a `draft`/`scheduled` one must all refuse. The UI-only
    // check in SignupButton is bypassable by calling the action directly, so
    // the two backends have to agree here or the guard is decorative.
    const gateRow = await fetchOpportunityRow(sb, opportunityId);
    if (!gateRow) throw new Error("That opportunity no longer exists.");
    const gate = oppFromRow(gateRow);
    if (gate.status !== "open") {
      throw new Error(
        gate.status === "closed"
          ? "Signups are closed for this event."
          : "That event isn't open for signups yet.",
      );
    }
    if (new Date(gate.endsAt).getTime() <= Date.now()) {
      throw new Error("That event has already ended.");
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

  async cancelSignup({ signupId, actor, asAdmin, reason }) {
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
      if (!owner) return; // unknown id — no-op, same as mock.ts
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
      if (error.code === "PGRST116") return; // no active row matched — no-op, same as mock.ts
      throw new Error(`signups cancel failed: ${error.message}`);
    }
    const su = data as SignupRow;
    await logAudit(sb, actor, asAdmin ? "signup.remove" : "signup.cancel", "signup", su.id,
      `${asAdmin ? "Removed" : "Cancelled"} ${su.student_name}${reason ? ` — ${reason}` : ""}`);
  },

  async listSignups(opportunityId) {
    return resolveForOpportunity(client(), opportunityId);
  },

  async listSignupsForStudent(studentEmail) {
    const sb = client();
    const { data, error } = await sb.from("signups").select("*").eq("student_email", studentEmail).eq("state", "active");
    if (error) throw new Error(`signups list failed: ${error.message}`);
    const mine = (data ?? []) as SignupRow[];
    const oppIds = [...new Set(mine.map((r) => r.opportunity_id))];
    if (oppIds.length === 0) return [];

    // Bulk-fetch every opportunity the student is signed up for, plus every
    // active signup across all of them, in two round trips instead of two
    // per opportunity — this runs on every "/" load for a signed-in student.
    const [oppsRes, activeRes] = await Promise.all([
      sb.from("opportunities").select("*").in("id", oppIds),
      sb.from("signups").select("*").in("opportunity_id", oppIds).eq("state", "active"),
    ]);
    if (oppsRes.error) throw new Error(`opportunities select failed: ${oppsRes.error.message}`);
    if (activeRes.error) throw new Error(`signups select failed: ${activeRes.error.message}`);
    const opportunities = new Map<string, Opportunity>();
    for (const r of (oppsRes.data ?? []) as OpportunityRow[]) opportunities.set(r.id, oppFromRow(r));
    const grouped = new Map<string, SignupRow[]>();
    for (const r of (activeRes.data ?? []) as SignupRow[]) {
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
    if (!suData) throw new Error("signup not found");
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

    const { data: existingHours, error: hoursErr } = await sb
      .from("hours_entries").select("id").eq("signup_id", signupId).maybeSingle();
    if (hoursErr) throw new Error(`hours_entries lookup failed: ${hoursErr.message}`);

    if (attended && !existingHours && opportunity) {
      const { error: insErr } = await sb.from("hours_entries").insert({
        student_email: su.student_email, student_name: su.student_name,
        signup_id: signupId, opportunity_id: opportunity.id, opportunity_title: opportunity.title,
        hours: opportunity.hoursValue, source: "attendance", created_by: actor,
      });
      if (insErr) throw new Error(`hours_entries insert failed: ${insErr.message}`);
    } else if (!attended && existingHours) {
      const { error: delErr } = await sb.from("hours_entries").delete().eq("signup_id", signupId);
      if (delErr) throw new Error(`hours_entries delete failed: ${delErr.message}`);
    }

    await logAudit(sb, actor, "signup.attendance", "signup", signupId,
      `${su.student_name}: ${attended ? `attended (+${opportunity?.hoursValue ?? 0}h)` : "marked not attended"}`);
  },

  async listStudents(): Promise<StudentSummary[]> {
    const sb = client();
    const [su, hr, st] = await Promise.all([
      sb.from("signups").select("student_email, student_name"),
      sb.from("hours_entries").select("student_email, student_name, hours, created_at"),
      sb.from("students").select("email, name, grade_level, student_id, asb_period, officer_scope, officer_role"),
    ]);
    if (su.error) throw new Error(`signups list failed: ${su.error.message}`);
    if (hr.error) throw new Error(`hours_entries list failed: ${hr.error.message}`);
    if (st.error) throw new Error(`students list failed: ${st.error.message}`);
    const known = new Map<string, string>();
    for (const r of su.data ?? []) known.set(r.student_email, r.student_name);
    for (const r of hr.data ?? []) known.set(r.student_email, r.student_name);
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
    for (const r of hr.data ?? []) {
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
    const { data, error } = await sb
      .from("hours_entries").select("*").eq("student_email", studentEmail)
      .order("created_at", { ascending: false });
    if (error) throw new Error(`hours_entries list failed: ${error.message}`);
    // "Hours earned" (the label this feeds on /me and /admin/hours) excludes
    // anything dated after today — see isEarned in derive.ts.
    const entries = earnedEntries((data ?? []).map((r) => hoursFromRow(r as HoursRow)), Date.now());
    return { entries, total: entries.reduce((t, h) => t + h.hours, 0) };
  },

  async getHoursForEmails(emails) {
    // Bulk equivalent of getHours() above, for callers that need every
    // roster member's hours at once (e.g. /admin/hours on a 163-person
    // roster) — one query instead of one per student. Same earned-entries
    // filtering as getHours, applied per email after grouping in memory.
    if (emails.length === 0) return new Map();
    const sb = client();
    const { data, error } = await sb
      .from("hours_entries").select("*").in("student_email", emails)
      .order("created_at", { ascending: false });
    if (error) throw new Error(`hours_entries list failed: ${error.message}`);
    const now = Date.now();
    const byEmail = new Map<string, HoursEntry[]>();
    for (const r of (data ?? []) as HoursRow[]) {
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
    const { data, error } = await sb
      .from("hours_entries").select("*")
      .gte("created_at", start).lte("created_at", end)
      .order("created_at", { ascending: false });
    if (error) throw new Error(`hours_entries report failed: ${error.message}`);
    const entries = (data ?? []).map((r) => hoursFromRow(r as HoursRow));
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
    if (!data) return; // already resolved (or missing) — no-op, matching mock's idempotence
    const req = hoursRequestFromRow(data as HoursRequestRow);
    if (decision === "approved") {
      await supabaseDb.adjustHours({
        studentEmail: req.studentEmail, studentName: req.studentName,
        hours: req.hours, note: req.justification, actor,
      });
    }
    await logAudit(sb, actor, decision === "approved" ? "hours_request.approve" : "hours_request.deny",
      "hours_request", req.id,
      `${decision === "approved" ? "Approved" : "Denied"} ${req.hours}h request from ${req.studentName}${req.voucherNote ? ` (voucher: ${req.voucherNote})` : ""}`);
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
    const { data, error } = await sb
      .from("club_submissions")
      .select("id, club_name, category, advisor1, advisor2, president_name, social_handle, meeting_schedule, meeting_location, school_year")
      .order("club_name", { ascending: true });
    if (error) throw new Error(`club_submissions public list failed: ${error.message}`);
    return (data ?? []).map((r) => safeClubFromRow(r as SafeClubRow));
  },

  async listAnnouncements(opts) {
    const sb = client();
    let q = sb.from("announcements").select("*");
    if (opts?.activeOnly) {
      q = q.or(`active_until.is.null,active_until.gte.${new Date().toISOString().slice(0, 10)}`);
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
    if (!data) return;
    await logAudit(sb, actor, "announcement.delete", "announcement", id,
      `Removed: ${(data as AnnouncementRow).body}`);
  },

  async listTriageCards(): Promise<TriageCard[]> {
    const sb = client();
    const opportunities = (await supabaseDb.listOpportunities({ includeHidden: true })) as Opportunity[];
    const signupsByOpportunity = new Map<string, ResolvedSignup[]>();
    if (opportunities.length > 0) {
      // One bulk query for every active signup across every opportunity,
      // instead of resolveForOpportunity's two queries (a redundant re-fetch
      // of the opportunity row we already have in hand, plus a signups
      // fetch) run once per opportunity. Capacity comes straight off the
      // `opportunities` array above — no re-fetch needed.
      const oppIds = opportunities.map((o) => o.id);
      const { data: signupRows, error: signupsErr } = await sb
        .from("signups").select("*")
        .in("opportunity_id", oppIds).eq("state", "active");
      if (signupsErr) throw new Error(`signups list failed: ${signupsErr.message}`);
      const grouped = new Map<string, SignupRow[]>();
      for (const r of (signupRows ?? []) as SignupRow[]) {
        const list = grouped.get(r.opportunity_id) ?? [];
        list.push(r);
        grouped.set(r.opportunity_id, list);
      }
      for (const o of opportunities) {
        signupsByOpportunity.set(o.id, resolveRows(grouped.get(o.id) ?? [], o.capacity));
      }
    }
    const [clubs, { classStandings }, decided, snoozed] = await Promise.all([
      supabaseDb.listClubForms(),
      supabaseDb.leaderboard(),
      sb.from("triage_decisions").select("card_id"),
      sb.from("triage_snoozes").select("card_id, until").gt("until", new Date().toISOString()),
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
    const pendingRequests = await supabaseDb.listHoursRequests({ status: "pending" });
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

  async resolveTriageCard({ cardId, decision, actor }) {
    const sb = client();

    if (decision === "remind_later") {
      const until = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const { error } = await sb.from("triage_snoozes").upsert({ card_id: cardId, until }, { onConflict: "card_id" });
      if (error) throw new Error(`triage_snoozes upsert failed: ${error.message}`);
      await logAudit(sb, actor, "triage.snooze", "triage_card", cardId, `Snoozed until ${until}`);
      return { ok: true, message: "Reminding you tomorrow" };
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
      await supabaseDb.resolveHoursRequest({ requestId, decision: yes ? "approved" : "denied", actor });
      return {
        ok: true,
        message: yes ? `+${req.hours}h approved for ${req.studentName}` : `Denied request from ${req.studentName}`,
      };
    }

    if (cardId.startsWith("att:")) {
      const signupId = cardId.slice(4);
      const { data, error } = await sb.from("signups").select("student_name").eq("id", signupId).maybeSingle();
      if (error) throw new Error(`signups select failed: ${error.message}`);
      if (!data) return { ok: false, message: "That signup is gone." };
      await supabaseDb.setAttendance({ signupId, attended: yes, actor });
      return {
        ok: true,
        message: `${(data as { student_name: string }).student_name} ${yes ? "marked present" : "marked absent"}`,
      };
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
      return { ok: true, message: yes ? `${row.title} delegated` : `${row.title} left as is` };
    }

    if (cardId === "clubs:pending") {
      const { data, error } = await sb.from("club_submissions")
        .update({ review_status: yes ? "approved" : "deferred", reviewed_by: actor, reviewed_at: new Date().toISOString() })
        .eq("review_status", "pending")
        .select("id");
      if (error) throw new Error(`club_submissions review update failed: ${error.message}`);
      const n = (data ?? []).length;
      if (n === 0) return { ok: false, message: "Nothing pending." };
      await logAudit(sb, actor, yes ? "club.approve" : "club.defer", "club", "batch",
        `${n} club ${n === 1 ? "file" : "files"} ${yes ? "approved" : "deferred"}`);
      return { ok: true, message: `${n} ${yes ? "approved" : "deferred"}` };
    }

    return { ok: false, message: "Unknown card." };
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
    if (error) throw new Error(`asb_tasks update failed: ${error.message}`);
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
      title: input.title, type: input.type, state: input.state, drive_url: input.driveUrl, created_by: input.createdBy,
    }).select().single();
    if (error) throw new Error(`paperwork_items insert failed: ${error.message}`);
    const item = paperworkFromRow(data as PaperworkRow);
    await logAudit(sb, input.createdBy, "paperwork.create", "paperwork", item.id, `Filed ${item.type}: "${item.title}"`);
    return item;
  },
  async updatePaperworkState(id, state, actor) {
    const sb = client();
    const { data, error } = await sb.from("paperwork_items").update({ state }).eq("id", id).select().single();
    if (error) throw new Error(`paperwork_items update failed: ${error.message}`);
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

    for (const [rawEmail, name] of SEED_STUDENTS) {
      const email = rawEmail.trim().toLowerCase();
      if (alreadyKnown.has(email)) studentsSkipped++; else studentsImported++;
      await touchStudent(sb, email, name);
    }
    for (const [rawEmail, name] of SEED_STAFF) {
      const email = rawEmail.trim().toLowerCase();
      if (alreadyKnown.has(email)) staffSkipped++; else staffImported++;
      await touchStudent(sb, email, name);
    }

    for (let index = 0; index < SEED_HOURS.length; index++) {
      const [rawEmail, name, hours, activityTitle, isoDate] = SEED_HOURS[index];
      const email = rawEmail.trim().toLowerCase();
      const historicalImportKey = `hist_${index.toString(36).padStart(4, "0")}`;
      const { data, error } = await sb.from("hours_entries").upsert({
        student_email: email, student_name: name, hours,
        opportunity_title: activityTitle, source: "admin_manual", note: null,
        created_by: actor, created_at: new Date(isoDate).toISOString(),
        historical: true, historical_import_key: historicalImportKey,
      }, { onConflict: "historical_import_key", ignoreDuplicates: true }).select();
      if (error) throw new Error(`hours_entries historical upsert failed: ${error.message}`);
      // ignoreDuplicates means a skipped row comes back as an empty array,
      // not an error — that's the idempotency signal for the second run.
      if (data && data.length > 0) hoursImported++; else hoursSkipped++;
    }

    await logAudit(sb, actor, "roster.import", "roster", "district-export-2026-08",
      `Imported ${studentsImported} students, ${staffImported} staff, ${hoursImported} historical hours entries ` +
      `(skipped ${studentsSkipped + staffSkipped} already-known people, ${hoursSkipped} already-imported hours rows)`);

    return { studentsImported, studentsSkipped, staffImported, staffSkipped, hoursImported, hoursSkipped };
  },
};
