import { atRiskWindow, rankAtRisk, type AtRiskRow } from "../core/at-risk";
import { schoolDateOf, shiftDateBy } from "../../opportunities/schedule";
import { calendarDb } from "./calendar";
import type { DataAPI } from "../api";
import type { HoursEntry, Leaderboard } from "../../types";
import { assertHoursAdjustment, assertHoursRequest, mapPostgresError, rosterRejection } from "../core";
import { writeError } from "../errors";
import { buildLeaderboard, earnedEntries, isEarned } from "../derive";
import { HoursRow, HoursRequestRow, hoursFromRow, hoursRequestFromRow } from "./rows";
import { client, logAudit, touchStudent, fetchAllRows, chunk } from "./helpers";
import { toGradeLevel } from "../../students";
import { db } from "./registry";

const EMAIL_CHUNK = 200;

/** Same rejections the mock throws: GZ009 (names who), GZ007, P0002, 22023, GZ021. */
function hoursRpcError(error: { code?: string; message: string; details?: string | null }, fn: string): Error {
  if (error.code === "GZ009") return rosterRejection(error.details);
  return mapPostgresError(error) ?? new Error(`${fn} failed: ${error.message}`);
}

export const hoursDb: Pick<
  DataAPI,
  "getHours" | "getHoursForEmails" | "getHoursReport" | "adjustHours" | "adjustHoursBulk" | "undoHoursBatch" | "leaderboard" | "listAtRiskStudents" | "getStudentTotal" | "createHoursRequest" | "listHoursRequests" | "resolveHoursRequest"
> = {
  async getHours(studentEmail) {
    const sb = client();
    const rows = await fetchAllRows<HoursRow>("hours_entries list failed", (from, to) => sb
      .from("hours_entries").select("*").eq("student_email", studentEmail)
      .is("voided_at", null)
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
    // Chunked so a big roster never builds an over-long IN (...) URL; each
    // chunk is paged separately past the 1,000-row cap.
    const rows: HoursRow[] = [];
    for (const part of chunk(emails, EMAIL_CHUNK)) {
      rows.push(...await fetchAllRows<HoursRow>("hours_entries list failed", (from, to) => sb
        .from("hours_entries").select("*").in("student_email", part)
        .is("voided_at", null)
        .order("created_at", { ascending: false }).order("id", { ascending: true })
        .range(from, to)));
    }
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
      .from("hours_entries").select("*").is("voided_at", null)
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

  async adjustHours({ studentEmail, hours, note, actor, batchId: givenBatchId }) {
    // A sane bound, independent of whatever the caller already checked
    // (actions.ts/admin-hours only reject zero/NaN): hours_entries.hours is
    // numeric(6,2), capped at 9999.99, so a typo like 50000 (meant to be 5.0)
    // would otherwise 500 here with an opaque numeric-overflow message. 999
    // is comfortably under that ceiling and far past any real volunteer-hours
    // correction. Mirrored in mock.ts's adjustHours and enforced again in
    // Postgres itself via the CHECK constraint in migration 0015, so no other
    // write path can hand the column a bad value either.
    assertHoursAdjustment(hours);
    const sb = client();
    // One-student batch through the 0033 RPC: it resolves the roster name and
    // inserts under its own batch id, so no direct hours_entries write is left.
    // The id is the idempotency key: a caller that reuses one gets the first
    // entry back (replayed), not a second credit. Without one, a retry made
    // after a lost response mints a fresh id and would credit twice.
    const batchId = givenBatchId ?? crypto.randomUUID();
    const { data: rpcData, error } = await sb.rpc("adjust_hours_bulk", {
      p_batch_id: batchId, p_emails: [studentEmail], p_hours: hours, p_note: note || null, p_actor: actor,
    });
    if (error) throw hoursRpcError(error, "adjust_hours_bulk");
    const replayed = (rpcData as { replayed?: boolean } | null)?.replayed === true;
    const { data, error: readError } = await sb.from("hours_entries").select("*")
      .eq("batch_id", batchId).eq("student_email", studentEmail.trim().toLowerCase()).single();
    if (readError) throw new Error(`hours_entries read failed: ${readError.message}`);
    const entry = hoursFromRow(data as HoursRow);
    const studentName = entry.studentName;
    if (replayed) return entry;
    await logAudit(sb, actor, "hours.adjust", "hours", entry.id, `${hours >= 0 ? "+" : ""}${hours}h for ${studentName}${note ? ` — ${note}` : ""}`);
    return entry;
  },

  async adjustHoursBulk({ batchId, emails, hours, note, actor }) {
    assertHoursAdjustment(hours);
    const { data, error } = await client().rpc("adjust_hours_bulk", {
      p_batch_id: batchId, p_emails: emails, p_hours: hours, p_note: note || null, p_actor: actor,
    });
    if (error) throw hoursRpcError(error, "adjust_hours_bulk");
    const r = data as { inserted: number; entry_count?: number; replayed?: boolean };
    return { batchId, inserted: r.inserted, entryCount: r.entry_count ?? r.inserted, replayed: r.replayed === true };
  },

  async undoHoursBatch({ batchId, actor }) {
    const { data, error } = await client().rpc("undo_hours_batch", { p_batch_id: batchId, p_actor: actor });
    if (error) throw hoursRpcError(error, "undo_hours_batch");
    return { voided: (data as { voided: number }).voided };
  },

  async leaderboard(): Promise<Leaderboard> {
    // Per-person earned totals are summed in Postgres (migration 0027,
    // leaderboard_students); ranking rules stay in derive.ts so mock and
    // Supabase can never drift on who counts as a student or how a class
    // average is computed.
    const sb = client();
    const rows = await fetchAllRows<{ email: string; name: string; grade_level: number | null; total_hours: number | string }>(
      "leaderboard_students failed",
      (from, to) => sb.rpc("leaderboard_students").range(from, to),
    );
    return buildLeaderboard(rows.map((r) => ({
      email: r.email, name: r.name, totalHours: Number(r.total_hours),
      gradeLevel: toGradeLevel(r.grade_level),
      studentId: null, asbPeriod: null, officerScope: "none", officerRole: null, accountStatus: "none",
    })));
  },

  async listAtRiskStudents(now = new Date()) {
    const today = schoolDateOf(now);
    const window = atRiskWindow(await calendarDb.getSettings(), today);
    if (!window) return [];
    const calendar = await calendarDb.listSchoolDays(window.start ?? shiftDateBy(window.period.closes_on, -400), shiftDateBy(window.period.closes_on, 60));
    const { data, error } = await client().rpc("at_risk_period_hours", { p_from: window.start as never, p_to: window.period.closes_on });
    if (error) throw new Error(`at_risk_period_hours failed: ${error.message}`);
    const rows: AtRiskRow[] = ((data ?? []) as { email: string; name: string; period_hours: number | string | null; last_shift_on: string | null }[]).map((r) => ({
      email: r.email, name: r.name, periodHours: Number(r.period_hours ?? 0), lastShiftOn: r.last_shift_on ?? null,
    }));
    return rankAtRisk(window, rows, calendar, today);
  },

  async getStudentTotal(email) {
    const { data, error } = await client().from("v_student_totals").select("total_hours")
      .eq("student_email", email.trim().toLowerCase()).maybeSingle();
    if (error) throw new Error(`v_student_totals select failed: ${error.message}`);
    return Number((data as { total_hours: number | string | null } | null)?.total_hours ?? 0);
  },

  async createHoursRequest({ studentEmail, studentName, hours, justification, voucherNote }) {
    // Validate the fixed limits before any I/O, then count pending (max 5).
    assertHoursRequest({ hours, justification, pendingCount: 0 });
    const sb = client();
    const { data: pending, error: pendingErr } = await sb
      .from("hours_requests").select("id").eq("student_email", studentEmail).eq("status", "pending");
    if (pendingErr) throw new Error(`hours_requests lookup failed: ${pendingErr.message}`);
    assertHoursRequest({ hours, justification, pendingCount: (pending ?? []).length });
    await touchStudent(sb, studentEmail, studentName);
    const { data, error } = await sb.from("hours_requests").insert({
      student_email: studentEmail, student_name: studentName, hours,
      justification, voucher_note: voucherNote ?? null, status: "pending",
    }).select().single();
    if (error) throw writeError("hours_requests insert", error);
    const req = hoursRequestFromRow(data as HoursRequestRow);
    await logAudit(sb, studentEmail, "hours_request.create", "hours_request", req.id,
      `${studentName} requested ${hours}h — ${justification}`);
    return req;
  },

  async listHoursRequests(opts) {
    const sb = client();
    // studentEmails is chunked so a long queue never builds an over-long IN (...) URL.
    const parts = opts?.studentEmails
      ? chunk([...new Set(opts.studentEmails.map((e) => e.trim().toLowerCase()))], EMAIL_CHUNK)
      : [null];
    const rows: HoursRequestRow[] = [];
    for (const part of parts) {
      rows.push(...await fetchAllRows<HoursRequestRow>("hours_requests list failed", (from, to) => {
        let q = sb.from("hours_requests").select("*");
        if (opts?.status) q = q.eq("status", opts.status);
        if (opts?.studentEmail) q = q.eq("student_email", opts.studentEmail.trim().toLowerCase());
        if (part) q = q.in("student_email", part);
        return q.order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, to);
      }));
    }
    return rows.map(hoursRequestFromRow).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
      const entry = await db().adjustHours({
        studentEmail: req.studentEmail,
        hours: req.hours, note: req.justification, actor,
      });
      awardedHoursEntryId = entry.id;
    }
    // The triage RPC writes this itself (0045_notifications.sql); this direct path keeps parity with the mock.
    const { error: noteError } = await sb.from("notifications").insert({
      student_email: req.studentEmail, kind: decision === "approved" ? "hours_approved" : "hours_denied",
      body: decision === "approved" ? `${req.hours}h approved. It is on your total.` : `Your ${req.hours}h request was denied. Ask your ASB advisor.`,
    });
    if (noteError) throw new Error(`notifications insert failed: ${noteError.message}`);
    await logAudit(sb, actor, decision === "approved" ? "hours_request.approve" : "hours_request.deny",
      "hours_request", req.id,
      `${decision === "approved" ? "Approved" : "Denied"} ${req.hours}h request from ${req.studentName}${req.voucherNote ? ` (voucher: ${req.voucherNote})` : ""}`);
    return { awardedHoursEntryId };
  },

};
