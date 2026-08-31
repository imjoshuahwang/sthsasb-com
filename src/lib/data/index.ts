// The single data interface for sthsasb.com. Server-side only.
// Agent B: implement SupabaseDataAPI with this exact interface and switch the
// `db` export on process.env.DATA_BACKEND === "supabase". Do not change shapes.

import type {
  Account, Announcement, AsbMessage, AsbTask, AuditEvent, ClubSubmission, GradeLevel,
  HoursEntry, HoursRequest, Leaderboard, MessageChannel, Opportunity, OpportunityWithCounts,
  PaperworkItem, PaperworkState, ResolvedSignup, Role, SafeClub, Signup, StudentProfile,
  StudentSummary, TaskStage, TriageCard, TriageDecision,
} from "../types";
import { mockDb } from "./mock";
import { supabaseDb } from "./supabase";

export interface DataAPI {
  getAccount(email: string): Promise<Account | null>;
  /** Fails if the email already has an account — first registration owns it. */
  createAccount(input: { email: string; name: string; passwordHash: string; role: Role }): Promise<Account>;
  setAccountPassword(input: { email: string; passwordHash: string; actor: string }): Promise<void>;

  listOpportunities(opts?: { includeHidden?: boolean }): Promise<OpportunityWithCounts[]>;
  getOpportunity(id: string): Promise<OpportunityWithCounts | null>;
  createOpportunity(input: Omit<Opportunity, "id" | "createdAt">): Promise<Opportunity>;
  updateOpportunity(id: string, patch: Partial<Opportunity>, actor: string): Promise<Opportunity>;
  deleteOpportunity(id: string, actor: string): Promise<void>;

  signUp(input: {
    opportunityId: string; studentEmail: string; studentName: string; wantsReminder?: boolean;
  }): Promise<ResolvedSignup>;
  cancelSignup(input: { signupId: string; actor: string; asAdmin?: boolean; reason?: string }): Promise<void>;
  listSignups(opportunityId: string): Promise<ResolvedSignup[]>;
  listSignupsForStudent(studentEmail: string): Promise<(ResolvedSignup & { opportunity: Opportunity })[]>;
  /** Fetch one signup by id regardless of state (active, cancelled, or
   *  admin-removed) — unlike listSignupsForStudent, which only returns a
   *  student's ACTIVE signups. Lets a caller (e.g. the Gatsby cancel route)
   *  tell "unknown id" apart from "not yours" apart from "already cancelled". */
  getSignup(signupId: string): Promise<Signup | null>;
  setAttendance(input: { signupId: string; attended: boolean; actor: string }): Promise<void>;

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
  /** Every known person (from signups AND hours entries) with their total.
   *  Includes staff — callers that rank people must filter with isStudentEmail. */
  listStudents(): Promise<StudentSummary[]>;
  setStudentGrade(input: {
    email: string; name: string; gradeLevel: GradeLevel | null; actor: string;
  }): Promise<void>;
  /** The full registration-time profile (grade, student ID, ASB period,
   *  officer seat). Upsert — registration is the normal caller, but an admin
   *  correcting a typo'd student ID goes through the same method. */
  getStudentProfile(email: string): Promise<StudentProfile | null>;
  setStudentProfile(input: {
    email: string; name: string; gradeLevel: GradeLevel | null; studentId: string | null;
    asbPeriod: string | null; officerScope: StudentProfile["officerScope"];
    officerRole: StudentProfile["officerRole"]; actor: string;
  }): Promise<void>;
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
  listHoursRequests(opts?: { status?: HoursRequest["status"] }): Promise<HoursRequest[]>;
  /** Approving grants the hours via adjustHours (same trail as a manual admin
   *  grant); denying just resolves the request. A double-resolve on the same
   *  request must never double-grant — implementations claim the pending row
   *  atomically before granting. */
  resolveHoursRequest(input: {
    requestId: string; decision: "approved" | "denied"; actor: string;
  }): Promise<void>;

  submitClubForm(
    input: Omit<ClubSubmission, "id" | "createdAt" | "reviewStatus" | "reviewedBy" | "reviewedAt">,
  ): Promise<ClubSubmission>;
  listClubForms(): Promise<ClubSubmission[]>;
  /** Privacy-safe projection for the public /clubs page — never returns
   *  presidentPhone, presidentEmail, or clubEmail. */
  listClubsPublic(): Promise<SafeClub[]>;

  /** Announcements feed the daily slide deck; activeOnly drops expired ones. */
  listAnnouncements(opts?: { activeOnly?: boolean }): Promise<Announcement[]>;
  createAnnouncement(input: {
    body: string; activeUntil?: string | null; createdBy: string; kind?: Announcement["kind"];
  }): Promise<Announcement>;
  deleteAnnouncement(id: string, actor: string): Promise<void>;

  /** The Gatsby triage deck: every decision waiting on an adult, newest need first. */
  listTriageCards(): Promise<TriageCard[]>;
  resolveTriageCard(input: {
    cardId: string; decision: TriageDecision; actor: string;
  }): Promise<{ ok: boolean; message: string }>;

  listAudit(limit?: number): Promise<AuditEvent[]>;

  listTasks(): Promise<AsbTask[]>;
  createTask(input: Omit<AsbTask, "id" | "createdAt">): Promise<AsbTask>;
  updateTaskStage(id: string, stage: TaskStage, actor: string): Promise<AsbTask>;
  listMessages(channel?: MessageChannel): Promise<AsbMessage[]>;
  sendMessage(input: Omit<AsbMessage, "id" | "createdAt">): Promise<AsbMessage>;
  listPaperwork(): Promise<PaperworkItem[]>;
  createPaperwork(input: Omit<PaperworkItem, "id" | "createdAt">): Promise<PaperworkItem>;
  updatePaperworkState(id: string, state: PaperworkState, actor: string): Promise<PaperworkItem>;

  /** One-time (but safely repeatable) load of the real ASB roster and its
   *  historical hours from src/lib/data/seed/roster.ts into the running
   *  backend. Manually triggered from /admin/import — never runs
   *  automatically, since an accidental re-run against a live Supabase
   *  database on every cold start would be dangerous. Already-known people
   *  and already-imported hours rows are skipped on a second run, so
   *  clicking the button twice never duplicates anything. */
  importRoster(actor: string): Promise<{
    studentsImported: number; studentsSkipped: number;
    staffImported: number; staffSkipped: number;
    hoursImported: number; hoursSkipped: number;
  }>;
}

/**
 * Which backend serves every read and write. A typo used to fall through to
 * the in-memory mock, so a production deploy with `DATA_BACKEND=supabse`
 * would boot fine, look fine, and lose every write on the next cold start.
 * Now an unrecognized value refuses to start, and production must say which
 * backend it wants rather than inheriting the dev default.
 */
function selectBackend(): DataAPI {
  const raw = process.env.DATA_BACKEND;
  const value = (raw ?? "").trim().toLowerCase();

  if (value === "supabase") return supabaseDb;
  if (value === "mock") return mockDb;
  if (value === "") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        'DATA_BACKEND is not set. Production must set it explicitly to "supabase" (or "mock" for a throwaway demo) — refusing to default to the in-memory mock.',
      );
    }
    return mockDb;
  }
  throw new Error(
    `DATA_BACKEND must be "mock" or "supabase" (got ${JSON.stringify(raw)}).`,
  );
}

// A typo is a typo at compile time too, so it fails the build rather than
// waiting for a request. Only the "unset in production" branch has to be
// deferred, because `next build` itself runs with NODE_ENV=production and
// would otherwise refuse to build on any machine without the variable set.
{
  const eager = (process.env.DATA_BACKEND ?? "").trim().toLowerCase();
  if (eager !== "" && eager !== "mock" && eager !== "supabase") selectBackend();
}

let resolved: DataAPI | null = null;

function backend(): DataAPI {
  if (!resolved) resolved = selectBackend();
  return resolved;
}

/**
 * Resolved on first use rather than at import, for the build reason above. A
 * production server started with DATA_BACKEND unset therefore throws on the
 * first request that touches data — loudly, in the logs — instead of quietly
 * serving the in-memory mock and losing every write on the next cold start.
 *
 * The traps below keep the proxy a faithful stand-in for the object it wraps:
 * `get` binds methods so `this` still works, and `has`/`ownKeys`/
 * `getOwnPropertyDescriptor` answer from the real backend rather than from
 * the empty target, so `"signUp" in db` and `Object.keys(db)` behave.
 */
export const db: DataAPI = new Proxy({} as DataAPI, {
  get(_t, prop: string | symbol) {
    const impl = backend() as unknown as Record<string | symbol, unknown>;
    const value = impl[prop];
    return typeof value === "function" ? value.bind(impl) : value;
  },
  has(_t, prop: string | symbol) {
    return prop in (backend() as object);
  },
  ownKeys() {
    return Reflect.ownKeys(backend() as object);
  },
  getOwnPropertyDescriptor(_t, prop: string | symbol) {
    const desc = Reflect.getOwnPropertyDescriptor(backend() as object, prop);
    // ownKeys must not report a key the target can't back, so every key the
    // backend owns is reported configurable.
    return desc && { ...desc, configurable: true };
  },
});

export { displayName } from "../students";
