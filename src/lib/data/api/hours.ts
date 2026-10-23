import type { AtRiskStudent } from "../core/at-risk";
import type { HoursEntry, HoursRequest, Leaderboard } from "../../types";

export interface HoursAPI {
  getHours(studentEmail: string): Promise<{ entries: HoursEntry[]; total: number }>;
  /** Bulk form of getHours — one call for an entire roster instead of one
   *  per student (e.g. /admin/hours). Same earned-entries filtering as
   *  getHours; a requested email with no entries still gets a `{ entries:
   *  [], total: 0 }` map entry rather than being omitted. */
  getHoursForEmails(emails: string[]): Promise<Map<string, { entries: HoursEntry[]; total: number }>>;
  /** Every HoursEntry with createdAt inside [start, end] (inclusive), grouped
   *  per student. Replaces looping GET /hours?email= once per roster member
   *  for a bulk/date-ranged report (e.g. the Telegram bot's weekly report). */
  getHoursReport(input: { start: string; end: string }): Promise<{
    students: { email: string; name: string; entries: HoursEntry[]; total: number }[];
    windowTotal: number;
  }>;
  adjustHours(input: {
    studentEmail: string; hours: number; note?: string; actor: string;
    /** Idempotency key: repeating an id returns the first entry and adds nothing. Made up if omitted. */
    batchId?: string;
  }): Promise<HoursEntry>;
  /** One batch of the same +/- adjustment for many students, all or nothing.
   *  The caller makes up `batchId`; sending the same id again replays instead of
   *  adding the hours twice (`inserted` 0, `entryCount` the batch's original size). Refuses the whole batch if anyone is off the roster. */
  adjustHoursBulk(input: {
    batchId: string; emails: string[]; hours: number; note?: string; actor: string;
  }): Promise<{ batchId: string; inserted: number; entryCount: number; replayed: boolean }>;
  /** Voids every entry of a batch (entries are never deleted). Once only. */
  undoHoursBatch(input: { batchId: string; actor: string }): Promise<{ voided: number }>;
  leaderboard(): Promise<Leaderboard>;
  /** One student's earned total (voided and future-dated rows excluded), 0 if none. */
  getStudentTotal(email: string): Promise<number>;
  /** Active roster students projected to miss the open grading period's target,
   *  worst first (#211). Empty outside the `at_risk_lead_days` window before the
   *  period closes; students who met the target are never listed. One totals pass. */
  listAtRiskStudents(now?: Date): Promise<AtRiskStudent[]>;
  /** A student's self-reported ask for hours ASB didn't track directly.
   *  Lands in the triage deck as a "hours_request" card until resolved. */
  createHoursRequest(input: {
    studentEmail: string; studentName: string; hours: number; justification: string;
    voucherNote?: string | null;
  }): Promise<HoursRequest>;
  listHoursRequests(opts?: { status?: HoursRequest["status"]; studentEmail?: string; studentEmails?: string[] }): Promise<HoursRequest[]>;
  /** Approving grants the hours via adjustHours (same trail as a manual admin
   *  grant); denying just resolves the request. A double-resolve on the same
   *  request must never double-grant — implementations claim the pending row
   *  atomically before granting. */
  resolveHoursRequest(input: {
    requestId: string; decision: "approved" | "denied"; actor: string;
  }): Promise<{ awardedHoursEntryId: string | null }>;
}
