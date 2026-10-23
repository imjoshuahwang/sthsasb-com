import { atRiskWindow, rankAtRisk, type AtRiskRow } from "../core/at-risk";
import { schoolDateOf, shiftDateBy } from "../../opportunities/schedule";
import { calendarDb } from "./calendar";
import type { HoursEntry, HoursRequest, Leaderboard } from "../../types";
import type { DataAPI } from "../api";
import { assertBatchUndoable, assertHoursAdjustment, assertHoursRequest, planBulkAdjust } from "../core";
import { buildLeaderboard, earnedEntries } from "../derive";
import { accountsDb } from "./accounts";
import { id, store, log } from "./store";
import { pushNotification } from "./notifications";
import { assertRostered, rosterName } from "./helpers";

export const hoursDb: Pick<DataAPI, "getHours" | "getHoursForEmails" | "getHoursReport" | "adjustHours" | "adjustHoursBulk" | "undoHoursBatch" | "leaderboard" | "listAtRiskStudents" | "getStudentTotal" | "createHoursRequest" | "listHoursRequests" | "resolveHoursRequest"> = {
  async getHours(studentEmail) {
    const s = store();
    // "Hours earned" (the label this feeds on /me and /admin/hours) excludes
    // anything dated after today — a scheduled-but-not-worked shift isn't a
    // hole in the history, it just hasn't happened.
    const entries = earnedEntries(
      s.hours.filter((h) => h.studentEmail === studentEmail && !h.voidedAt),
      Date.now(),
    ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { entries, total: entries.reduce((t, h) => t + h.hours, 0) };
  },
  async getHoursForEmails(emails) {
    const s = store();
    const now = Date.now();
    const result = new Map<string, { entries: HoursEntry[]; total: number }>();
    for (const email of emails) {
      const entries = earnedEntries(
        s.hours.filter((h) => h.studentEmail === email && !h.voidedAt),
        now,
      ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      result.set(email, { entries, total: entries.reduce((t, h) => t + h.hours, 0) });
    }
    return result;
  },
  async getHoursReport({ start, end }) {
    const s = store();
    const inWindow = s.hours.filter((h) => !h.voidedAt && h.createdAt >= start && h.createdAt <= end);
    const byStudent = new Map<string, { email: string; name: string; entries: HoursEntry[]; total: number }>();
    for (const h of inWindow) {
      const bucket = byStudent.get(h.studentEmail) ?? { email: h.studentEmail, name: h.studentName, entries: [], total: 0 };
      bucket.entries.push(h);
      bucket.total += h.hours;
      byStudent.set(h.studentEmail, bucket);
    }
    const students = [...byStudent.values()]
      .map((b) => ({ ...b, entries: b.entries.sort((a, c) => c.createdAt.localeCompare(a.createdAt)) }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    return { students, windowTotal: students.reduce((t, st) => t + st.total, 0) };
  },
  async adjustHours({ studentEmail, hours, note, actor, batchId: givenBatchId }) {
    // A sane bound, independent of whatever the caller already checked
    // (actions.ts/admin-hours only reject zero/NaN): Supabase's hours_entries
    // .hours column is numeric(6,2), capped at 9999.99, and a typo like 50000
    // (meant to be 5.0) would pass mock's old zero/NaN-only check, get
    // written locally, then fail on Supabase with an opaque numeric overflow
    // error — same input, two different outcomes. 999 is comfortably under
    // that ceiling and far past any real volunteer-hours correction. Mirrored
    // in supabase.ts's adjustHours and enforced again in Postgres itself via
    // the CHECK constraint in migration 0015.
    assertHoursAdjustment(hours);
    // Same path as the Supabase side: a one-student batch, so the same roster
    // rule (GZ009 -> 403, raised by adjustHoursBulk) applies and the entry carries a batch id.
    const batchId = givenBatchId ?? crypto.randomUUID();
    const res = await hoursDb.adjustHoursBulk({ batchId, emails: [studentEmail], hours, note, actor });
    const s = store();
    const key = studentEmail.trim().toLowerCase();
    const h = s.hours.find((x) => x.batchId === batchId && x.studentEmail === key)!;
    // A replayed id hands back the original entry and writes nothing new.
    if (res.replayed) return h;
    const studentName = h.studentName;
    log(s, actor, "hours.adjust", "hours", h.id,
      `${hours >= 0 ? "+" : ""}${hours}h for ${studentName}${note ? ` — ${note}` : ""}`);
    return h;
  },
  async adjustHoursBulk({ batchId, emails, hours, note, actor }) {
    assertHoursAdjustment(hours);
    const s = store();
    // One synchronous mutation, like the RPC's single transaction.
    // The mock seeds students without a roster import, so anyone it knows counts as rostered.
    const known = new Set<string>([...s.roster.keys(), ...s.importedPeople.keys(), ...s.accounts.keys(), ...s.signups.map((x) => x.studentEmail), ...s.hours.map((h) => h.studentEmail)]);
    const plan = planBulkAdjust({ batchId, emails, onRoster: (e) => known.has(e), batches: s.hoursBatches });
    if (plan.kind === "replay") return { batchId, inserted: 0, entryCount: plan.entryCount, replayed: true };
    const createdAt = new Date().toISOString();
    for (const email of plan.emails) {
      s.hours.push({
        id: id(s, "hr"), studentEmail: email, studentName: rosterName(s, email), hours,
        note: note || null, source: "admin_manual", createdBy: actor, createdAt, batchId,
      });
    }
    s.hoursBatches.set(batchId, { id: batchId, entryCount: plan.emails.length, undoneAt: null });
    log(s, actor, "hours.bulk_adjust", "hours_batch", batchId, `${hours}h x ${plan.emails.length}`);
    return { batchId, inserted: plan.emails.length, entryCount: plan.emails.length, replayed: false };
  },
  async undoHoursBatch({ batchId, actor }) {
    const s = store();
    const batch = assertBatchUndoable(s.hoursBatches.get(batchId));
    const at = new Date().toISOString();
    let voided = 0;
    for (const h of s.hours) {
      if (h.batchId === batchId && !h.voidedAt) { h.voidedAt = at; voided++; }
    }
    batch.undoneAt = at;
    log(s, actor, "hours.batch_undo", "hours_batch", batchId, `Voided ${voided} entries`);
    return { voided };
  },
  async listAtRiskStudents(now = new Date()) {
    const today = schoolDateOf(now);
    const window = atRiskWindow(await calendarDb.getSettings(), today);
    if (!window) return [];
    const calendar = await calendarDb.listSchoolDays(window.start ?? shiftDateBy(window.period.closes_on, -400), shiftDateBy(window.period.closes_on, 60));
    const s = store();
    const stamp = now.getTime();
    const rows: AtRiskRow[] = [...s.roster.values()].filter((r) => r.active).map((r) => {
      const earned = s.hours.filter((h) => h.studentEmail === r.email && !h.voidedAt && Date.parse(h.createdAt) <= stamp);
      const inPeriod = earned.filter((h) => schoolDateOf(h.createdAt) <= window.period.closes_on && (window.start === null || schoolDateOf(h.createdAt) >= window.start));
      const last = earned.filter((h) => h.hours > 0).map((h) => h.createdAt).sort().pop();
      return {
        email: r.email, name: `${r.firstName} ${r.lastName}`.trim(),
        periodHours: inPeriod.reduce((t, h) => t + h.hours, 0), lastShiftOn: last ? schoolDateOf(last) : null,
      };
    });
    return rankAtRisk(window, rows, calendar, today);
  },

  async getStudentTotal(email) {
    const me = email.trim().toLowerCase();
    return earnedEntries(store().hours.filter((h) => h.studentEmail === me && !h.voidedAt), Date.now())
      .reduce((t, h) => t + h.hours, 0);
  },
  async leaderboard(): Promise<Leaderboard> {
    return buildLeaderboard(await accountsDb.listStudents());
  },

  async createHoursRequest({ studentEmail, studentName, hours, justification, voucherNote }) {
    const s = store();
    assertRostered(s, studentEmail);
    assertHoursRequest({
      hours, justification,
      pendingCount: s.hoursRequests.filter((r) => r.status === "pending" && r.studentEmail === studentEmail).length,
    });
    const req: HoursRequest = {
      id: id(s, "hq"), studentEmail, studentName, hours, justification,
      voucherNote: voucherNote ?? null, status: "pending",
      createdAt: new Date().toISOString(), resolvedAt: null, resolvedBy: null,
    };
    s.hoursRequests.push(req);
    log(s, studentEmail, "hours_request.create", "hours_request", req.id,
      `${studentName} requested ${hours}h — ${justification}`);
    return req;
  },
  async listHoursRequests(opts) {
    const s = store();
    return s.hoursRequests
      .filter((r) => !opts?.status || r.status === opts.status)
      .filter((r) => !opts?.studentEmails || opts.studentEmails.some((e) => e.trim().toLowerCase() === r.studentEmail.trim().toLowerCase()))
      .filter((r) => !opts?.studentEmail || r.studentEmail.trim().toLowerCase() === opts.studentEmail.trim().toLowerCase())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async resolveHoursRequest({ requestId, decision, actor }) {
    const s = store();
    // Synchronous claim, matching signUp's discipline: read-check-write with
    // no `await` in between, so a double-resolve (two admins racing the same
    // triage card) can't both pass the pending check and double-grant hours.
    const req = s.hoursRequests.find((r) => r.id === requestId);
    if (!req) throw new Error("Hours request not found.");
    if (req.status !== "pending") return { awardedHoursEntryId: null }; // already resolved — no-op
    req.status = decision;
    req.resolvedAt = new Date().toISOString();
    req.resolvedBy = actor;
    let awardedHoursEntryId: string | null = null;
    if (decision === "approved") {
      const entry = await hoursDb.adjustHours({
        studentEmail: req.studentEmail,
        hours: req.hours, note: req.justification, actor,
      });
      const stored = s.hours.find((h) => h.id === entry.id);
      if (stored) stored.requestId = req.id; // mirrors hours_entries.request_id (0039)
      awardedHoursEntryId = entry.id;
    }
    pushNotification(s, req.studentEmail, decision === "approved" ? "hours_approved" : "hours_denied",
      decision === "approved" ? `${req.hours}h approved. It is on your total.` : `Your ${req.hours}h request was denied. Ask your ASB advisor.`);
    log(s, actor, decision === "approved" ? "hours_request.approve" : "hours_request.deny",
      "hours_request", req.id,
      `${decision === "approved" ? "Approved" : "Denied"} ${req.hours}h request from ${req.studentName}${req.voucherNote ? ` (voucher: ${req.voucherNote})` : ""}`);
    return { awardedHoursEntryId };
  },
};
