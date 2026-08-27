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
  Account, AccountRole, AuditEvent, ClubSubmission, HoursEntry, Opportunity,
  OpportunityStatus, PasswordResetRequest,
  ResolvedSignup, SignupState,
} from "../types";
import type { DataAPI } from "./index";
import { roundUpHours } from "../hours";
import { isSignupWindowClosed, SIGNUP_CLOSE_HOURS_BEFORE } from "../signup-policy";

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

interface OpportunityRow {
  id: string; title: string; description: string; location: string;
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
}

interface AuditRow {
  id: string; actor: string; action: string; entity: string; entity_id: string;
  detail: string; at: string;
}

interface ClubRow {
  id: string; club_name: string; advisor1: string; advisor2: string | null;
  president_name: string; president_phone: string; president_email: string;
  club_email: string | null; social_handle: string | null; meeting_schedule: string;
  meeting_location: string; submitted_by: string; school_year: string; created_at: string;
}

function clubFromRow(r: ClubRow): ClubSubmission {
  return {
    id: r.id, clubName: r.club_name, advisor1: r.advisor1, advisor2: r.advisor2,
    presidentName: r.president_name, presidentPhone: r.president_phone,
    presidentEmail: r.president_email, clubEmail: r.club_email, socialHandle: r.social_handle,
    meetingSchedule: r.meeting_schedule, meetingLocation: r.meeting_location,
    submittedBy: r.submitted_by, schoolYear: r.school_year, createdAt: r.created_at,
  };
}

// Postgres `numeric` columns come back from PostgREST as strings (to avoid
// silent float precision loss) — always coerce before doing arithmetic.
const num = (v: string | number): number => (typeof v === "number" ? v : parseFloat(v));

function oppFromRow(r: OpportunityRow): Opportunity {
  return {
    id: r.id, title: r.title, description: r.description, location: r.location,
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
  };
}

function auditFromRow(r: AuditRow): AuditEvent {
  return { id: r.id, actor: r.actor, action: r.action, entity: r.entity, entityId: r.entity_id, detail: r.detail, at: r.at };
}

interface AccountRow {
  id: string; email: string; name: string; role: AccountRole;
  password_hash: string; must_change_password: boolean;
  created_at: string; last_login_at: string | null;
}

interface ResetRow {
  id: string; email: string; name: string; status: PasswordResetRequest["status"];
  requested_at: string; decided_at: string | null; decided_by: string | null;
  temp_password: string | null;
}

function accountFromRow(r: AccountRow): Account {
  return {
    id: r.id, email: r.email, name: r.name, role: r.role,
    passwordHash: r.password_hash, mustChangePassword: r.must_change_password,
    createdAt: r.created_at, lastLoginAt: r.last_login_at,
  };
}

function resetFromRow(r: ResetRow): PasswordResetRequest {
  return {
    id: r.id, email: r.email, name: r.name, status: r.status,
    requestedAt: r.requested_at, decidedAt: r.decided_at,
    decidedBy: r.decided_by, tempPassword: r.temp_password,
  };
}

async function logAudit(
  sb: SupabaseClient, actor: string, action: string, entity: string, entityId: string, detail: string,
) {
  await sb.from("audit_log").insert({ actor, action, entity, entity_id: entityId, detail });
}

/** Confirmed vs waitlist — derived exactly as mock.ts does, in app code not SQL. */
function resolveRows(rows: SignupRow[], capacity: number): ResolvedSignup[] {
  return rows
    .filter((r) => r.state === "active")
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((r, i) => ({
      ...signupFromRow(r),
      slot: i < capacity ? ("confirmed" as const) : ("waitlist" as const),
      position: i < capacity ? i + 1 : i - capacity + 1,
    }));
}

const round = (n: number) => Math.round(n * 100) / 100;

type Window = { startsAt: string; endsAt: string } | undefined;
/** Semester window -> inclusive timestamp bounds on created_at. */
function bounds(w: Window): { from: string; to: string } | null {
  if (!w) return null;
  return { from: `${w.startsAt}T00:00:00Z`, to: `${w.endsAt}T23:59:59Z` };
}

export const supabaseDb: DataAPI = {
  async listOpportunities(opts) {
    const sb = client();
    let q = sb.from("opportunities").select("*").order("starts_at", { ascending: true });
    if (!opts?.includeHidden) q = q.in("status", ["open", "closed"]);
    const { data, error } = await q;
    if (error) throw new Error(`opportunities list failed: ${error.message}`);
    const opps = (data ?? []).map((r) => oppFromRow(r as OpportunityRow));
    if (!opps.length) return [];
    const { data: sus, error: suErr } = await sb.from("signups")
      .select("*").in("opportunity_id", opps.map((o) => o.id));
    if (suErr) throw new Error(`signups list failed: ${suErr.message}`);
    return opps.map((o) => {
      const rows = ((sus ?? []) as SignupRow[]).filter((r) => r.opportunity_id === o.id);
      const resolved = resolveRows(rows, o.capacity);
      const confirmed = resolved.filter((r) => r.slot === "confirmed").length;
      return { ...o, confirmedCount: confirmed, waitlistCount: resolved.length - confirmed, spotsLeft: Math.max(0, o.capacity - confirmed) };
    });
  },

  async getOpportunity(oid) {
    const sb = client();
    const { data, error } = await sb.from("opportunities").select("*").eq("id", oid).maybeSingle();
    if (error) throw new Error(`opportunity get failed: ${error.message}`);
    if (!data) return null;
    const o = oppFromRow(data as OpportunityRow);
    const { data: sus } = await sb.from("signups").select("*").eq("opportunity_id", oid);
    const resolved = resolveRows((sus ?? []) as SignupRow[], o.capacity);
    const confirmed = resolved.filter((r) => r.slot === "confirmed").length;
    return { ...o, confirmedCount: confirmed, waitlistCount: resolved.length - confirmed, spotsLeft: Math.max(0, o.capacity - confirmed) };
  },

  async createOpportunity(input) {
    const sb = client();
    const { data, error } = await sb.from("opportunities").insert({
      title: input.title, description: input.description, location: input.location,
      starts_at: input.startsAt, ends_at: input.endsAt, capacity: input.capacity,
      hours_value: input.hoursValue, color: input.color, image_url: input.imageUrl ?? null,
      status: input.status, publish_at: input.publishAt ?? null, created_by: input.createdBy,
    }).select().single();
    if (error) throw new Error(`opportunity insert failed: ${error.message}`);
    const o = oppFromRow(data as OpportunityRow);
    await logAudit(sb, input.createdBy, "opportunity.create", "opportunity", o.id, `Created "${o.title}" (${o.capacity} spots)`);
    return o;
  },

  async updateOpportunity(oid, patch, actor) {
    const sb = client();
    const row: Record<string, unknown> = {};
    if (patch.title !== undefined) row.title = patch.title;
    if (patch.description !== undefined) row.description = patch.description;
    if (patch.location !== undefined) row.location = patch.location;
    if (patch.startsAt !== undefined) row.starts_at = patch.startsAt;
    if (patch.endsAt !== undefined) row.ends_at = patch.endsAt;
    if (patch.capacity !== undefined) row.capacity = patch.capacity;
    if (patch.hoursValue !== undefined) row.hours_value = patch.hoursValue;
    if (patch.color !== undefined) row.color = patch.color;
    if (patch.imageUrl !== undefined) row.image_url = patch.imageUrl;
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.publishAt !== undefined) row.publish_at = patch.publishAt;
    const { data, error } = await sb.from("opportunities").update(row).eq("id", oid).select().single();
    if (error) throw new Error(`opportunity update failed: ${error.message}`);
    const o = oppFromRow(data as OpportunityRow);
    await logAudit(sb, actor, "opportunity.update", "opportunity", o.id, `Edited "${o.title}": ${Object.keys(patch).join(", ") || "no-op"}`);
    return o;
  },

  async deleteOpportunity(oid, actor) {
    const sb = client();
    const { data: existing } = await sb.from("opportunities").select("title").eq("id", oid).maybeSingle();
    const { error } = await sb.from("opportunities").delete().eq("id", oid);
    if (error) throw new Error(`opportunity delete failed: ${error.message}`);
    await logAudit(sb, actor, "opportunity.delete", "opportunity", oid,
      `Deleted "${(existing as { title?: string } | null)?.title ?? oid}"`);
  },

  async signUp({ opportunityId, studentEmail, studentName, wantsReminder }) {
    const sb = client();
    const email = studentEmail.toLowerCase();
    const { data: opp } = await sb.from("opportunities").select("capacity, starts_at").eq("id", opportunityId).maybeSingle();
    const capacity = (opp as { capacity?: number } | null)?.capacity ?? 0;
    const startsAt = (opp as { starts_at?: string } | null)?.starts_at ?? null;
    const { data: existingRows } = await sb.from("signups").select("*").eq("opportunity_id", opportunityId);
    const mine = ((existingRows ?? []) as SignupRow[]).find((r) => r.student_email === email && r.state === "active");
    if (mine) return resolveRows((existingRows ?? []) as SignupRow[], capacity).find((r) => r.id === mine.id)!;

    // Signups close SIGNUP_CLOSE_HOURS_BEFORE hours before the shift starts —
    // same rule the mock backend enforces (see lib/signup-policy.ts).
    if (startsAt && isSignupWindowClosed(startsAt, Date.now())) {
      throw new Error(`Signups closed ${SIGNUP_CLOSE_HOURS_BEFORE}h before the shift starts.`);
    }
    const { error } = await sb.from("signups").insert({
      opportunity_id: opportunityId, student_email: email, student_name: studentName,
      state: "active", wants_reminder: !!wantsReminder,
    });
    if (error) throw new Error(`signup insert failed: ${error.message}`);
    const { data: after } = await sb.from("signups").select("*").eq("opportunity_id", opportunityId);
    const resolved = resolveRows((after ?? []) as SignupRow[], capacity);
    const r = resolved.find((x) => x.studentEmail === email)!;
    await logAudit(sb, email, "signup.create", "signup", r.id,
      `${studentName} signed up (${r.slot}${r.slot === "waitlist" ? ` #${r.position}` : ""})`);
    return r;
  },

  async cancelSignup({ signupId, actor, asAdmin, reason }) {
    const sb = client();
    const { data, error } = await sb.from("signups").update({
      state: asAdmin ? "removed_admin" : "cancelled_self",
      state_changed_by: actor, state_reason: reason ?? null,
    }).eq("id", signupId).eq("state", "active").select().maybeSingle();
    if (error) throw new Error(`signup cancel failed: ${error.message}`);
    if (!data) return;
    const su = signupFromRow(data as SignupRow);
    await logAudit(sb, actor, asAdmin ? "signup.remove" : "signup.cancel", "signup", su.id,
      `${asAdmin ? "Removed" : "Cancelled"} ${su.studentName}${reason ? ` — ${reason}` : ""}`);
  },

  async listSignups(opportunityId) {
    const sb = client();
    const { data: opp } = await sb.from("opportunities").select("capacity").eq("id", opportunityId).maybeSingle();
    const { data, error } = await sb.from("signups").select("*").eq("opportunity_id", opportunityId);
    if (error) throw new Error(`signups list failed: ${error.message}`);
    return resolveRows((data ?? []) as SignupRow[], (opp as { capacity?: number } | null)?.capacity ?? 0);
  },

  async listSignupsForStudent(studentEmail) {
    const sb = client();
    const email = studentEmail.toLowerCase();
    const { data: mine, error } = await sb.from("signups").select("*").eq("student_email", email).eq("state", "active");
    if (error) throw new Error(`signups list failed: ${error.message}`);
    const rows = (mine ?? []) as SignupRow[];
    if (!rows.length) return [];
    const oppIds = [...new Set(rows.map((r) => r.opportunity_id))];
    const { data: opps } = await sb.from("opportunities").select("*").in("id", oppIds);
    const { data: allSignups } = await sb.from("signups").select("*").in("opportunity_id", oppIds);
    const out: (ResolvedSignup & { opportunity: Opportunity })[] = [];
    for (const o of ((opps ?? []) as OpportunityRow[]).map(oppFromRow)) {
      const forOpp = ((allSignups ?? []) as SignupRow[]).filter((r) => r.opportunity_id === o.id);
      const resolved = resolveRows(forOpp, o.capacity).find((r) => r.studentEmail === email);
      if (resolved) out.push({ ...resolved, opportunity: o });
    }
    return out;
  },

  async setAttendance({ signupId, attended, actor }) {
    const sb = client();
    const { data: suRow, error } = await sb.from("signups").update({ attended }).eq("id", signupId).select().maybeSingle();
    if (error) throw new Error(`attendance update failed: ${error.message}`);
    if (!suRow) throw new Error("signup not found");
    const su = signupFromRow(suRow as SignupRow);
    const { data: oppRow } = await sb.from("opportunities").select("*").eq("id", su.opportunityId).maybeSingle();
    const opp = oppRow ? oppFromRow(oppRow as OpportunityRow) : null;
    const { data: existing } = await sb.from("hours_entries").select("id").eq("signup_id", signupId).maybeSingle();

    if (attended && !existing && opp) {
      await sb.from("hours_entries").insert({
        student_email: su.studentEmail, student_name: su.studentName,
        signup_id: signupId, opportunity_id: opp.id, opportunity_title: opp.title,
        // Same whole-hour rule as the mock backend (see lib/hours.ts).
        hours: roundUpHours(opp.hoursValue), source: "attendance", created_by: actor,
      });
    } else if (!attended && existing) {
      await sb.from("hours_entries").delete().eq("signup_id", signupId);
    }
    await logAudit(sb, actor, "signup.attendance", "signup", signupId,
      `${su.studentName}: ${attended ? `attended (+${roundUpHours(opp?.hoursValue ?? 0)}h)` : "marked not attended"}`);
  },

  async getHours(studentEmail, window) {
    const sb = client();
    let q = sb.from("hours_entries").select("*")
      .eq("student_email", studentEmail.toLowerCase())
      .order("created_at", { ascending: false });
    const b = bounds(window);
    if (b) q = q.gte("created_at", b.from).lte("created_at", b.to);
    const { data, error } = await q;
    if (error) throw new Error(`hours list failed: ${error.message}`);
    const entries = (data ?? []).map((r) => hoursFromRow(r as HoursRow));
    return { entries, total: round(entries.reduce((t, h) => t + h.hours, 0)) };
  },

  async listStudents(window) {
    const sb = client();
    const { data: accts } = await sb.from("accounts").select("email,name").eq("role", "student");
    let q = sb.from("hours_entries").select("student_email,student_name,hours");
    const b = bounds(window);
    if (b) q = q.gte("created_at", b.from).lte("created_at", b.to);
    const { data: hrs, error } = await q;
    if (error) throw new Error(`hours aggregate failed: ${error.message}`);

    const known = new Map<string, string>();
    for (const a of (accts ?? []) as { email: string; name: string }[]) known.set(a.email, a.name);
    const totals = new Map<string, number>();
    for (const h of (hrs ?? []) as { student_email: string; student_name: string; hours: string | number }[]) {
      known.set(h.student_email, known.get(h.student_email) ?? h.student_name);
      totals.set(h.student_email, (totals.get(h.student_email) ?? 0) + num(h.hours));
    }
    return [...known.entries()]
      .map(([email, name]) => ({ email, name, totalHours: round(totals.get(email) ?? 0) }))
      .sort((a, b2) => b2.totalHours - a.totalHours || a.name.localeCompare(b2.name));
  },

  async adjustHours({ studentEmail, studentName, hours, note, actor, occurredAt }) {
    const sb = client();
    const row: Record<string, unknown> = {
      student_email: studentEmail.toLowerCase(), student_name: studentName,
      hours, note: note ?? null, source: "admin_manual", created_by: actor,
    };
    if (occurredAt) row.created_at = occurredAt;
    const { data, error } = await sb.from("hours_entries").insert(row).select().single();
    if (error) throw new Error(`hours insert failed: ${error.message}`);
    const h = hoursFromRow(data as HoursRow);
    await logAudit(sb, actor, "hours.adjust", "hours", h.id,
      `${hours >= 0 ? "+" : ""}${hours}h for ${studentName}${note ? ` — ${note}` : ""}`);
    return h;
  },

  async leaderboard(window) {
    const rows = await supabaseDb.listStudents(window);
    const ranked = rows.filter((r) => r.totalHours > 0);
    const disp = (n: string) => {
      const p = n.trim().split(/\s+/);
      return p.length === 1 ? p[0] : `${p[0]} ${p[p.length - 1][0].toUpperCase()}.`;
    };
    const avg = ranked.length ? ranked.reduce((t, r) => t + r.totalHours, 0) / ranked.length : 0;
    return {
      topEarner: ranked[0] ? { displayName: disp(ranked[0].name), hours: ranked[0].totalHours } : null,
      // Rounded up, not to one decimal — matches the mock backend.
      classAverage: roundUpHours(avg),
      top: ranked.slice(0, 5).map((r) => ({ displayName: disp(r.name), hours: r.totalHours })),
    };
  },

  async listHoursDates() {
    const sb = client();
    const { data, error } = await sb.from("hours_entries").select("created_at");
    if (error) throw new Error(`hours dates failed: ${error.message}`);
    return (data ?? []).map((r) => (r as { created_at: string }).created_at);
  },

  async getAccount(email) {
    const sb = client();
    const { data, error } = await sb.from("accounts").select("*").eq("email", email.trim().toLowerCase()).maybeSingle();
    if (error) throw new Error(`account get failed: ${error.message}`);
    return data ? accountFromRow(data as AccountRow) : null;
  },

  async createAccount({ email, name, role, passwordHash }) {
    const sb = client();
    const { data, error } = await sb.from("accounts").insert({
      email: email.trim().toLowerCase(), name, role, password_hash: passwordHash,
    }).select().single();
    if (error) {
      if (error.code === "23505") throw new Error("An account with that email already exists.");
      throw new Error(`account insert failed: ${error.message}`);
    }
    const a = accountFromRow(data as AccountRow);
    await logAudit(sb, a.email, "account.create", "account", a.id, `${name} created a ${role} account`);
    return a;
  },

  async updateAccount(email, patch) {
    const sb = client();
    const row: Record<string, unknown> = {};
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.role !== undefined) row.role = patch.role;
    if (patch.passwordHash !== undefined) row.password_hash = patch.passwordHash;
    if (patch.mustChangePassword !== undefined) row.must_change_password = patch.mustChangePassword;
    if (patch.lastLoginAt !== undefined) row.last_login_at = patch.lastLoginAt;
    const { data, error } = await sb.from("accounts").update(row).eq("email", email.trim().toLowerCase()).select().maybeSingle();
    if (error) throw new Error(`account update failed: ${error.message}`);
    if (!data) throw new Error("account not found");
    return accountFromRow(data as AccountRow);
  },

  async listAccounts(role) {
    const sb = client();
    let q = sb.from("accounts").select("*").order("name", { ascending: true });
    if (role) q = q.eq("role", role);
    const { data, error } = await q;
    if (error) throw new Error(`accounts list failed: ${error.message}`);
    return (data ?? []).map((r) => accountFromRow(r as AccountRow));
  },

  async createResetRequest({ email, name }) {
    const sb = client();
    const key = email.trim().toLowerCase();
    const { data: open } = await sb.from("password_reset_requests")
      .select("*").eq("email", key).eq("status", "pending").maybeSingle();
    if (open) return resetFromRow(open as ResetRow);
    const { data, error } = await sb.from("password_reset_requests")
      .insert({ email: key, name, status: "pending" }).select().single();
    if (error) throw new Error(`reset request failed: ${error.message}`);
    const req = resetFromRow(data as ResetRow);
    await logAudit(sb, key, "reset.request", "account", key, `${name} asked for a password reset`);
    return req;
  },

  async listResetRequests(status) {
    const sb = client();
    let q = sb.from("password_reset_requests").select("*").order("requested_at", { ascending: false });
    if (status) q = q.eq("status", status);
    const { data, error } = await q;
    if (error) throw new Error(`reset list failed: ${error.message}`);
    return (data ?? []).map((r) => resetFromRow(r as ResetRow));
  },

  async decideResetRequest({ id: rid, approve, actor, tempPassword, passwordHash }) {
    const sb = client();
    const { data, error } = await sb.from("password_reset_requests").update({
      status: approve ? "approved" : "denied",
      decided_at: new Date().toISOString(), decided_by: actor,
      temp_password: approve ? tempPassword ?? null : null,
    }).eq("id", rid).select().single();
    if (error) throw new Error(`reset decide failed: ${error.message}`);
    const req = resetFromRow(data as ResetRow);
    if (approve && passwordHash) {
      await sb.from("accounts")
        .update({ password_hash: passwordHash, must_change_password: true })
        .eq("email", req.email);
    }
    await logAudit(sb, actor, approve ? "reset.approve" : "reset.deny", "account", req.email,
      `${approve ? "Approved" : "Denied"} password reset for ${req.name}`);
    return req;
  },

  async listClubForms() {
    const sb = client();
    const { data, error } = await sb.from("club_submissions").select("*").order("club_name", { ascending: true });
    if (error) throw new Error(`club_submissions list failed: ${error.message}`);
    return (data ?? []).map((r) => clubFromRow(r as ClubRow));
  },

  async listAudit(limit = 100) {
    const sb = client();
    const { data, error } = await sb.from("audit_log").select("*").order("at", { ascending: false }).limit(limit);
    if (error) throw new Error(`audit_log list failed: ${error.message}`);
    return (data ?? []).map((r) => auditFromRow(r as AuditRow));
  },
};
