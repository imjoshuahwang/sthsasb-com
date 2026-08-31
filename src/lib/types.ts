// Domain vocabulary for sthsasb.com. Every surface (student, admin, Gatsby API,
// clubs) builds against these shapes. The mock backend implements them today;
// the Supabase backend replaces it behind the same interface.

export type OpportunityStatus = "draft" | "scheduled" | "open" | "closed" | "archived";

// Category drives the tab strip on the opportunity board. Free text in the
// database so Mr. Pham can add one without a deploy; CATEGORIES is only the
// ordering hint for tabs whose category is known.
export const CATEGORIES = ["Events", "Athletics", "Club support", "Workroom", "Fundraising"] as const;
export type OpportunityCategory = (typeof CATEGORIES)[number] | (string & {});

export interface Opportunity {
  id: string;
  title: string;
  description: string; // the why + how to coordinate
  location: string;
  category: string; // tab bucket on the board; "" means uncategorised
  startsAt: string; // ISO
  endsAt: string; // ISO
  capacity: number;
  hoursValue: number; // hours earned when attendance is confirmed
  color: string; // Canvas-style card band color (hex); imageUrl wins if set
  imageUrl?: string | null;
  status: OpportunityStatus;
  publishAt?: string | null; // when status === "scheduled"
  createdBy: string;
  createdAt: string;
}

export type SignupState = "active" | "cancelled_self" | "removed_admin";

export interface Signup {
  id: string;
  opportunityId: string;
  studentEmail: string;
  studentName: string; // canonical full name from the signed-in account
  state: SignupState;
  attended: boolean | null; // null until an admin confirms attendance
  wantsReminder: boolean;
  createdAt: string; // click order — decides confirmed vs waitlist
  stateChangedBy?: string | null;
  stateReason?: string | null;
}

// Confirmed vs waitlist is DERIVED, never stored: active signups for an
// opportunity, ordered by createdAt — the first `capacity` are confirmed,
// the rest are the waitlist. Cancellations promote automatically.
export interface ResolvedSignup extends Signup {
  slot: "confirmed" | "waitlist";
  position: number; // 1-based within its slot group
}

export interface OpportunityWithCounts extends Opportunity {
  confirmedCount: number;
  waitlistCount: number;
  spotsLeft: number;
}

export interface HoursEntry {
  id: string;
  studentEmail: string;
  studentName: string;
  signupId?: string | null; // set when created by attendance confirmation
  opportunityId?: string | null;
  opportunityTitle?: string | null;
  hours: number;
  source: "attendance" | "admin_manual" | "gatsby";
  note?: string | null;
  createdBy: string;
  createdAt: string;
  /** True only for rows created by the one-time real-roster import (see
   *  db.importRoster, triggered from /admin/import) rather than earned live
   *  in the app. createdAt already holds the real historical date from the
   *  district export — this flag is what tells the UI to badge the entry as
   *  historical instead of rendering it like a fresh one. Absent/false on
   *  every entry earned the normal way. */
  historical?: boolean;
}

export interface AuditEvent {
  id: string;
  actor: string;
  action: string; // "opportunity.update", "signup.remove", "hours.adjust", ...
  entity: string;
  entityId: string;
  detail: string; // plain-language description of what changed
  at: string;
}

// Free text in the database, same pattern as OpportunityCategory, so Mr.
// Pham can add a bucket without a deploy — CLUB_CATEGORIES is only the
// ordering/taxonomy hint for the admin filter tabs (see clubs-table.tsx).
export const CLUB_CATEGORIES = ["Volunteer", "Academic", "Gaming", "Writing", "Diplomacy", "Other"] as const;
export type ClubCategory = (typeof CLUB_CATEGORIES)[number] | (string & {});

export interface ClubSubmission {
  id: string;
  clubName: string;
  /** Free-text taxonomy bucket — see CLUB_CATEGORIES. Not sensitive, so it's
   *  also on SafeClub for the public /clubs page (not built this wave). */
  category: string;
  advisor1: string;
  advisor2?: string | null;
  presidentName: string;
  presidentPhone: string;
  presidentEmail: string;
  clubEmail?: string | null;
  socialHandle?: string | null;
  meetingSchedule: string;
  meetingLocation: string;
  submittedBy: string;
  schoolYear: string; // "2026-27"
  createdAt: string;
  /** Set by the triage deck. "pending" until Mr. Pham approves or defers it. */
  reviewStatus: ClubReviewStatus;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
}

export type ClubReviewStatus = "pending" | "approved" | "deferred";

// Grade level is the only grouping the leaderboard uses. Anything else
// (advisory group, committee, "the poster crew") is an admin-side breakdown,
// never a public standing.
export type GradeLevel = 9 | 10 | 11 | 12;
export const GRADE_LEVELS: GradeLevel[] = [9, 10, 11, 12];
export const GRADE_LABELS: Record<GradeLevel, string> = {
  9: "Freshmen",
  10: "Sophomores",
  11: "Juniors",
  12: "Seniors",
};

// Class officers (one group of 5 per grade) and the exec board (one group of
// 5, school-wide) share 4 of their 5 role names — only the 5th differs
// ("publicist" for a class, "event_coordinator" for exec board) — so one
// union covers both instead of two near-duplicate enums.
export const OFFICER_ROLES = [
  "president", "vice_president", "secretary", "publicist", "treasurer", "event_coordinator",
] as const;
export type OfficerRole = (typeof OFFICER_ROLES)[number];
export const CLASS_OFFICER_ROLES: OfficerRole[] = ["president", "vice_president", "secretary", "publicist", "treasurer"];
export const EXEC_BOARD_ROLES: OfficerRole[] = ["president", "vice_president", "treasurer", "secretary", "event_coordinator"];
export const OFFICER_ROLE_LABELS: Record<OfficerRole, string> = {
  president: "President",
  vice_president: "Vice President",
  secretary: "Secretary",
  publicist: "Publicist",
  treasurer: "Treasurer",
  event_coordinator: "Event Coordinator",
};

/** "none" = regular ASB student. "class" = one of the 5 officer seats for
 *  their own grade (see CLASS_OFFICER_ROLES). "exec_board" = one of the 5
 *  school-wide exec board seats (see EXEC_BOARD_ROLES) — grade-independent. */
export type OfficerScope = "none" | "class" | "exec_board";

/**
 * Per-student profile info collected at registration, beyond the bare
 * credential (Account). Keyed by email, one row per student — see
 * lib/data/mock.ts (Store.studentProfiles) and the `students` table in
 * supabase.ts for the two backends that implement this.
 */
export interface StudentProfile {
  email: string;
  gradeLevel: GradeLevel | null;
  studentId: string | null;
  /** Free text, e.g. "Period 4" — the district's bell schedule isn't fixed
   *  enough (zero period, block days) to force into a closed enum. */
  asbPeriod: string | null;
  officerScope: OfficerScope;
  /** Null when officerScope is "none"; otherwise one of CLASS_OFFICER_ROLES
   *  or EXEC_BOARD_ROLES depending on officerScope. */
  officerRole: OfficerRole | null;
}

export interface StudentSummary {
  email: string;
  name: string;
  totalHours: number;
  gradeLevel: GradeLevel | null;
  studentId?: string | null;
  asbPeriod?: string | null;
  officerScope?: OfficerScope;
  officerRole?: OfficerRole | null;
}

export interface ClassStanding {
  grade: GradeLevel;
  label: string;
  studentCount: number; // students in that grade with any hours
  totalHours: number;
  averageHours: number; // totalHours / studentCount, 1dp
}

export interface Leaderboard {
  topEarner: { displayName: string; hours: number } | null;
  classAverage: number; // mean total across students with any hours
  top: { displayName: string; hours: number }[]; // top 5
  /** Grade-level standings, best average first. Students only. */
  classStandings: ClassStanding[];
  topClass: ClassStanding | null;
  /** Students with hours but no grade on file — admin-only surface. */
  ungraded: { displayName: string; hours: number }[];
  /** Non-student, non-admin accounts excluded from student rankings. */
  excludedNonStudents: number;
  /** Students with a grade on file, out of every student on the roster. Class
   *  standings only cover the graded ones, so the UI can say how much of the
   *  school the standings actually represent instead of implying all of it. */
  gradedStudents: number;
  studentCount: number;
  /** The staff side of the same board — teachers ranked among themselves.
   *  Separate fields, never merged into the student numbers above: staff hold
   *  ~90% of all logged hours, so one combined list is a list of teachers. */
  staff: StaffBoard;
}

/** Mirror of the student side: same shape, same `First L.` rendering. */
export interface StaffBoard {
  topEarner: { displayName: string; hours: number } | null;
  averageHours: number; // mean total across staff with any hours
  top: { displayName: string; hours: number }[]; // top 5
  /** Staff accounts with any hours — admin-only, it is a headcount. */
  earnerCount: number;
}

export type AnnouncementKind = "info" | "event" | "urgent";

export interface Announcement {
  id: string;
  body: string;
  /** ISO date (inclusive). null = runs until deleted. */
  activeUntil: string | null;
  createdBy: string;
  createdAt: string;
  kind: AnnouncementKind;
}

export type TriageKind = "attendance" | "staffing" | "club_review" | "hours_request";

/**
 * One decision card in the Gatsby triage deck. `id` is deterministic — it
 * encodes the kind and the subject — so a decision can be replayed against
 * the underlying record without the client holding any state.
 */
export interface TriageCard {
  id: string;
  kind: TriageKind;
  question: string; // the whole card, in one line
  context: string; // when/where, one line
  meta: string | null; // consequence of Yes, e.g. "+4h"
  yesLabel: string;
  noLabel: string;
}

/** "remind_later" is the only outcome resolveTriageCard persists without
 *  touching the underlying record — it snoozes the card (see
 *  Store.triageSnoozedUntil / the `triage_snoozes` table) so it resurfaces
 *  instead of being decided. The deck's "skip" (up-swipe) gesture never
 *  reaches the server at all — it's a client-only reorder — so it isn't a
 *  member of this type. */
export type TriageDecision = "yes" | "no" | "remind_later";

/**
 * A student's self-reported ask for hours ASB didn't track directly (e.g. an
 * off-roster volunteer shift). Sits in the triage deck until an admin/staff
 * member approves (grants the hours via adjustHours) or denies it.
 */
export interface HoursRequest {
  id: string;
  studentEmail: string;
  studentName: string;
  hours: number;
  justification: string;
  voucherNote?: string | null; // optional supporting note/reference, e.g. "signed slip with Ms. X"
  status: "pending" | "approved" | "denied";
  createdAt: string;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
}

export type TaskStage = "backlog" | "in_progress" | "review" | "completed";

export interface AsbTask {
  id: string;
  title: string;
  stage: TaskStage;
  event: string | null;
  assignee: string | null;
  createdBy: string;
  createdAt: string;
}

export type MessageChannel = "mr-pham" | "homecoming" | "rallies" | "fundraisers";

export interface AsbMessage {
  id: string;
  channel: MessageChannel;
  body: string;
  author: string;
  createdAt: string;
}

export type PaperworkState = "draft" | "submitted" | "under_review" | "approved" | "tabled" | "rejected" | "completed";

/** Status-only workflow record. Files remain in the district Google Drive. */
export interface PaperworkItem {
  id: string;
  title: string;
  type: string;
  state: PaperworkState;
  driveUrl: string | null;
  createdBy: string;
  createdAt: string;
}

/**
 * Who someone is, for permission purposes. Derived from the email address at
 * every read (see lib/auth/deriveRole) rather than trusted from the session
 * cookie — changing ADMIN_EMAILS takes effect on the next request instead of
 * requiring every outstanding cookie to be invalidated.
 *
 * admin   — ADMIN_EMAILS (Mr. Pham, Josh). Super-admin: password resets,
 *           role management.
 * staff   — any other @esuhsd.org address that registered with the invite
 *           code. Full admin shell minus the super-admin panels (password
 *           resets, role management) — everything else, including the
 *           leaderboard's admin breakdown, is staff-visible too.
 * student — @students.esuhsd.org. Student side only.
 */
export type Role = "admin" | "staff" | "student";

export interface SessionUser {
  email: string;
  name: string;
  role: Role;
  /** Convenience alias for role === "admin" (super-admin gates). */
  isAdmin: boolean;
  /** True for both admin and staff — the gate for /admin/* itself. */
  isStaff: boolean;
  /** Whether this student has completed their StudentProfile, read straight
   *  off the session cookie (see src/lib/auth/session.ts). `undefined` means
   *  the cookie predates this field (a pre-existing v1 session) — callers
   *  must fall back to a live `db.getStudentProfile` check in that case,
   *  same as src/proxy.ts does. Always `true` for staff/admin, who never
   *  have profiles. */
  profileComplete: boolean | undefined;
}

export interface Account {
  email: string;
  name: string;
  passwordHash: string;
  /** Persisted at registration for audit only. getSession() never reads it;
   *  the live role is always re-derived from the email. */
  role: Role;
  createdAt: string;
  updatedAt: string;
}

/** What the public /clubs page is allowed to receive. No phone, no personal
 *  email, no club email — see the privacy incident this fixes. */
export interface SafeClub {
  id: string;
  clubName: string;
  category: string;
  advisor1: string;
  advisor2?: string | null;
  presidentName: string;
  socialHandle?: string | null;
  meetingSchedule: string;
  meetingLocation: string;
  schoolYear: string;
}
