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
    studentEmail: string; studentName: string; hours: number; note?: string; actor: string;
    source?: HoursEntry["source"];
  }): Promise<HoursEntry>;
  leaderboard(): Promise<Leaderboard>;
  /** A student's self-reported ask for hours ASB didn't track directly.
   *  Lands in the triage deck as a "hours_request" card until resolved. */
  createHoursRequest(input: {
    studentEmail: string; studentName: string; hours: number; justification: string;
    voucherNote?: string | null;
  }): Promise<HoursRequest>;
  listHoursRequests(opts?: { status?: HoursRequest["status"]; studentEmail?: string }): Promise<HoursRequest[]>;
  /** Approving grants the hours via adjustHours (same trail as a manual admin
   *  grant); denying just resolves the request. A double-resolve on the same
   *  request must never double-grant — implementations claim the pending row
   *  atomically before granting. */
  resolveHoursRequest(input: {
    requestId: string; decision: "approved" | "denied"; actor: string;
  }): Promise<{ awardedHoursEntryId: string | null }>;
}
