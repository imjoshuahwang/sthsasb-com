// The single data interface for sthsasb.com. Server-side only.
// Agent B: implement SupabaseDataAPI with this exact interface and switch the
// `db` export on process.env.DATA_BACKEND === "supabase". Do not change shapes.

import type {
  Account, AccountStatus, Announcement, AsbMessage, AsbTask, AuditEvent, ClubSubmission, EventPlan,
  GradeLevel, HoursEntry, HoursRequest, Leaderboard, MessageChannel, Opportunity, OpportunityEvent,
  OpportunitySchedule, OpportunitySeries, OpportunityStatus, OpportunityWithCounts,
  PaperworkItem, PaperworkState, ResolvedSignup, Role, SafeClub, SchoolDate, SeriesEditScope,
  ShiftTemplate, Signup, StudentProfile, StudentSummary, TaskStage, TriageCard, TriageDecision,
  TriageHistoryEntry, StudentMessage,
} from "../types";

export interface DataAPI {
  getAccount(email: string): Promise<Account | null>;
  /** Fails if the email already has an account — first registration owns it. */
  bumpSessionGeneration(email: string): Promise<void>;
  createAccount(input: { email: string; name: string; passwordHash: string; role: Role }): Promise<Account>;
  setAccountPassword(input: { email: string; passwordHash: string; actor: string }): Promise<void>;
  /** "deactivated" and "deleted" both block sign-in and drop the account off
   *  the active roster; neither touches any signup/hours/audit row, which is
   *  what makes both reversible by setting status back to "active". Callers
   *  own the password-confirmation gate — this just writes the state. */
  /** True only when a roster row has this email AND this student ID (#102).
   *  Rows with no ID on file never match. */
  matchRoster(input: { email: string; studentId: string }): Promise<boolean>;
  /** Staff accounts awaiting admin approval, oldest first. */
  listPendingStaff(): Promise<Account[]>;
  setAccountStatus(input: { email: string; status: AccountStatus; actor: string }): Promise<void>;
  /** Permanently removes a student's account and every student-owned record.
   *  This is intentionally distinct from setAccountStatus(): it cannot be
   *  undone. The caller must verify the target's name before invoking it. */
  permanentlyDeleteStudent(input: { email: string; actor: string }): Promise<void>;
  /** Renames the login/display name — the accounts row and the students
   *  directory row both carry it, so this keeps both in sync. Does not
   *  rewrite name snapshots already frozen on old signup/hours rows. */
  setAccountName(input: { email: string; name: string; actor: string }): Promise<void>;
  /** Moves an account to a new email — the primary key everywhere a student
   *  is referenced. Updates accounts, the students directory row, and every
   *  studentEmail column across signups/hours/hours-requests/messages so
   *  nothing is orphaned under the old address. Fails if `newEmail` is
   *  already taken. */
  renameStudentEmail(input: { oldEmail: string; newEmail: string; actor: string }): Promise<void>;

  listOpportunities(opts?: { includeHidden?: boolean }): Promise<OpportunityWithCounts[]>;
  getOpportunity(id: string): Promise<OpportunityWithCounts | null>;
  /** Creates ONE dated shift. `eventId` is optional here and only here: the
   *  legacy callers (admin quick-add, the Gatsby `create_event` action) know
   *  nothing about parent events, so an omitted eventId means "wrap this shift
   *  in its own single-shift event", exactly as migration 0013 did for the
   *  rows that predate the model. Passing one attaches the shift to an
   *  existing event instead. bonusHours defaults to 0. */
  createOpportunity(
    input: Omit<Opportunity, "id" | "createdAt" | "eventId" | "bonusHours">
      & { eventId?: string; seriesId?: string | null; bonusHours?: number },
  ): Promise<Opportunity>;
  /** Lowering capacity below the confirmed count is a 409 DataRejection unless
   *  `confirmCapacityBelowConfirmed` is set. */
  updateOpportunity(
    id: string,
    patch: Partial<Opportunity>,
    actor: string,
    opts?: { confirmCapacityBelowConfirmed?: boolean },
  ): Promise<Opportunity>;
  deleteOpportunity(id: string, actor: string): Promise<void>;

  // --- Parent events, series, and recurrence -------------------------------
  // An Opportunity is one dated shift; an OpportunityEvent is the plan that
  // owns it. Everything below operates on the plan. Nothing below changes the
  // meaning of `opportunityId` anywhere else in this interface — it is still
  // one dated occurrence, and still the signup target.

  /** Every event with its series and its dated shifts. `includeHidden` matches
   *  listOpportunities: false hides draft/scheduled/archived shifts from
   *  students, and an event whose shifts are all hidden is omitted. */
  listEventPlans(opts?: { includeHidden?: boolean }): Promise<EventPlan[]>;
  getEventPlan(eventId: string): Promise<EventPlan | null>;
  /** Just the named events, and nothing hanging off them. For callers that
   *  need an event's name or colour beside a shift they already have — the
   *  public board's grouping header, the Gatsby read routes — and would
   *  otherwise call listEventPlans and throw away every series, every sibling
   *  shift, and a bulk signup count to get at one string.
   *
   *  On this interface rather than only on the backend that needed it first:
   *  a narrow read that exists on one implementation has to be discovered at
   *  runtime by the caller, which means a rename silently degrades every
   *  caller back to the slow path with nothing failing. Declared here, the
   *  compiler enforces that both backends keep it. Unknown ids are skipped,
   *  so the result may be shorter than the input; order is not guaranteed. */
  getEventsByIds(ids: string[]): Promise<OpportunityEvent[]>;
  /** The event that owns a given shift, for the "back to the event" links on
   *  the occurrence page. Null only if the id is unknown. */
  getEventPlanForOpportunity(opportunityId: string): Promise<EventPlan | null>;
  /** Public occurrence-page data. Unlike the planner read above, this never
   * loads series or hidden shifts; event metadata is read only for multi-date
   * events. */
  getPublicOpportunityDetail(opportunityId: string): Promise<{
    opportunity: OpportunityWithCounts; event: OpportunityEvent | null; siblings: OpportunityWithCounts[];
  } | null>;

  /**
   * Creates the event, its optional series, and every generated occurrence in
   * ONE call. Atomic on purpose: a partial publish leaves students able to
   * sign up for a Tuesday of an event that does not exist, and the recovery is
   * manual. Implementations must expand the schedule through
   * src/lib/opportunities (never their own date math) so the planner preview
   * and the saved rows can never disagree, and must reject a schedule the Zod
   * schema rejects rather than silently truncating it.
   *
   * `series` omitted (or its schedule omitted) means a one-off event whose
   * shifts are exactly the `shifts` given. Explicit `shifts` are created in
   * addition to the expanded series occurrences.
   */
  createEventPlan(input: {
    event: Omit<OpportunityEvent, "id" | "createdAt">;
    series?: { template: ShiftTemplate; schedule: OpportunitySchedule } | null;
    shifts?: { startsAt: string; endsAt: string; template: ShiftTemplate }[];
    status: OpportunityStatus;
    publishAt?: string | null;
    imageUrl?: string | null;
    actor: string;
  }): Promise<EventPlan>;

  /**
   * Duplicates an event onto a new first date. Structure and RELATIVE timing
   * survive — every shift moves by the same whole-day delta between the
   * source's earliest date and `firstDate`, keeping a three-day event three
   * days long — and nothing else does: no signups, no attendance, no earned
   * hours, ever. The copy is created as a draft unless `status` says
   * otherwise, so nobody publishes a duplicate by accident.
   */
  copyEvent(input: {
    eventId: string;
    firstDate: SchoolDate;
    name?: string;
    status?: OpportunityStatus;
    actor: string;
  }): Promise<EventPlan>;

  /**
   * Edits a series through one of its occurrences, at the scope the organizer
   * chose:
   *   "occurrence" — only `opportunityId`; it is detached from the series
   *                  (seriesId cleared) so a later "all" edit cannot undo the
   *                  deliberate exception.
   *   "future"     — that occurrence and every later one; the series is split,
   *                  the earlier occurrences keep the old template.
   *   "series"     — every occurrence of the series, past ones included.
   * A schedule change (dates added or removed) is only meaningful at "future"
   * or "series" scope. Occurrences that already have signups are never
   * deleted silently: implementations cancel-and-report rather than dropping
   * a roster, and the returned plan reflects what actually happened.
   */
  updateSeries(input: {
    seriesId: string;
    opportunityId: string;
    scope: SeriesEditScope;
    template?: Partial<ShiftTemplate>;
    schedule?: OpportunitySchedule;
    actor: string;
  }): Promise<EventPlan>;

  updateEvent(
    eventId: string,
    patch: Partial<Omit<OpportunityEvent, "id" | "createdAt" | "createdBy">>,
    actor: string,
  ): Promise<OpportunityEvent>;
  /** Deletes the event, its series, and its shifts. Cascades to signups the
   *  same way deleteOpportunity already does. */
  deleteEvent(eventId: string, actor: string): Promise<void>;
  listSeries(eventId: string): Promise<OpportunitySeries[]>;

  signUp(input: {
    opportunityId: string; studentEmail: string; studentName: string; wantsReminder?: boolean;
  }): Promise<ResolvedSignup>;
  cancelSignup(input: {
    signupId: string; actor: string; asAdmin?: boolean; reason?: string; studentMessage?: string;
  }): Promise<void>;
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
  listHoursRequests(opts?: { status?: HoursRequest["status"]; studentEmail?: string }): Promise<HoursRequest[]>;
  /** Approving grants the hours via adjustHours (same trail as a manual admin
   *  grant); denying just resolves the request. A double-resolve on the same
   *  request must never double-grant — implementations claim the pending row
   *  atomically before granting. */
  resolveHoursRequest(input: {
    requestId: string; decision: "approved" | "denied"; actor: string;
  }): Promise<{ awardedHoursEntryId: string | null }>;

  submitClubForm(
    input: Omit<ClubSubmission, "id" | "createdAt" | "reviewStatus" | "reviewedBy" | "reviewedAt">,
  ): Promise<ClubSubmission>;
  listClubForms(): Promise<ClubSubmission[]>;
  /** Privacy-safe projection for the public /clubs page — never returns
   *  presidentPhone, presidentEmail, or clubEmail. */
  listClubsPublic(): Promise<SafeClub[]>;

  /** Announcements feed the admin dashboard; activeOnly drops expired ones. */
  listAnnouncements(opts?: { activeOnly?: boolean }): Promise<Announcement[]>;
  createAnnouncement(input: {
    body: string; activeUntil?: string | null; createdBy: string; kind?: Announcement["kind"];
  }): Promise<Announcement>;
  deleteAnnouncement(id: string, actor: string): Promise<void>;

  /** Private staff-to-student notes, including the explanation attached to an
   * admin signup removal. These are read only by the recipient's own page. */
  listStudentMessages(studentEmail: string): Promise<StudentMessage[]>;
  sendStudentMessage(input: {
    studentEmail: string; body: string; author: string; signupId?: string | null;
  }): Promise<StudentMessage>;

  /** The Gatsby triage deck: every decision waiting on an adult, newest need first. */
  listTriageCards(): Promise<TriageCard[]>;
  /** `sessionId` groups every card resolved in one continuous visit to a
   *  kind's deck — omit it and each decision gets its own singleton session.
   *  `historyId` on a successful resolution is what a later undo targets. */
  resolveTriageCard(input: {
    cardId: string; decision: TriageDecision; actor: string; sessionId?: string;
  }): Promise<{ ok: true; message: string; historyId: string } | { ok: false; message: string }>;
  /** Today's decisions (school-timezone day), newest first — the undo
   *  timeline's data source. */
  listTriageHistory(): Promise<TriageHistoryEntry[]>;
  /** Reverts exactly one decision. Refuses (ok:false) if it was already
   *  reverted, or if the record it touched has since moved on in a way that
   *  makes an automatic revert unsafe — see each backend's revertOne. */
  undoTriageDecision(input: { historyId: string; actor: string }): Promise<{ ok: boolean; message: string }>;
  /** Reverts this decision and every not-yet-reverted decision that happened
   *  after it (newest first), regardless of session — this is both "undo the
   *  deck I just did" (pass that deck-session's first entry) and "roll back
   *  to this point in the timeline" (pass any entry). Partial failure is
   *  reported, not silently swallowed: entries that can't revert safely are
   *  skipped and named in the message, the rest still revert. */
  undoTriageFrom(input: { historyId: string; actor: string }): Promise<{ ok: boolean; message: string; revertedCount: number }>;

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
function selectBackend(): "mock" | "supabase" {
  const raw = process.env.DATA_BACKEND;
  const value = (raw ?? "").trim().toLowerCase();

  if (value === "supabase") return "supabase";
  if (value === "mock") {
    // Vercel previews (VERCEL_ENV=preview, NODE_ENV=production) may run the
    // mock as a click-through demo; the production deployment never may.
    if (process.env.VERCEL_ENV === "production") {
      throw new Error(
        'DATA_BACKEND=mock is refused on the Vercel production deployment (VERCEL_ENV=production). Set DATA_BACKEND=supabase; mock is for local dev and preview deployments only.',
      );
    }
    return "mock";
  }
  if (value === "") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        'DATA_BACKEND is not set. Production must set it explicitly to "supabase" (or "mock" on a Vercel preview) — refusing to default to the in-memory mock.',
      );
    }
    return "mock";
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
  if (eager !== "" && eager !== "supabase") {
    if (eager !== "mock" || process.env.VERCEL_ENV === "production") selectBackend();
  }
}

let resolved: Promise<DataAPI> | null = null;

/** Imports only the chosen backend, so the mock seed (and its fake roster)
 *  never ships in a Supabase-backed bundle and Supabase code never loads for
 *  the mock. */
function backend(): Promise<DataAPI> {
  if (!resolved) {
    const name = selectBackend();
    resolved = (name === "supabase"
      ? import("./supabase").then((m) => m.supabaseDb)
      : import("./mock").then((m) => m.mockDb));
  }
  return resolved;
}

/**
 * Resolved on first use rather than at import, for the build reason above. A
 * production server started with DATA_BACKEND unset therefore throws on the
 * first request that touches data — loudly, in the logs — instead of quietly
 * serving the in-memory mock and losing every write on the next cold start.
 *
 * Every DataAPI member is async, so the proxy returns a function that awaits
 * the lazily imported backend and then calls the real method with `this` bound.
 */
export const db: DataAPI = new Proxy({} as DataAPI, {
  get(_t, prop: string | symbol) {
    if (typeof prop === "symbol" || prop === "then") return undefined;
    return async (...args: unknown[]) => {
      const impl = (await backend()) as unknown as Record<string, (...a: unknown[]) => unknown>;
      return impl[prop](...args);
    };
  },
});

export { displayName } from "../students";
