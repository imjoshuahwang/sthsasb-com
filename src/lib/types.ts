// Domain vocabulary for sthsasb.com. Every surface (student pages, Mr. Pham's
// dashboard) builds against these shapes. The mock backend implements them
// today; the Supabase backend replaces it behind the same interface.

export type OpportunityStatus = "draft" | "scheduled" | "open" | "closed" | "archived";

export interface Opportunity {
  id: string;
  title: string;
  description: string; // the why + how to coordinate
  location: string;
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
  source: "attendance" | "admin_manual";
  note?: string | null;
  createdBy: string;
  createdAt: string;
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

export interface ClubSubmission {
  id: string;
  clubName: string;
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
}

export interface Leaderboard {
  topEarner: { displayName: string; hours: number } | null;
  classAverage: number; // mean total across students with any hours
  top: { displayName: string; hours: number }[]; // top 5
}

export type Role = "student" | "staff" | "admin";

export interface SessionUser {
  email: string;
  name: string;
  role: Role;
  /** role === "admin". Kept as its own field because every admin gate reads it. */
  isAdmin: boolean;
  /** role !== "student" — staff and admins both. */
  isStaff: boolean;
}


// ---------------------------------------------------------------------------
// v2 domains — roster, staff hours, resets, tasks, messages, paperwork.
// These are owned by `src/lib/data/ops.ts`, not by the DataAPI above: the
// DataAPI is the frozen contract the Supabase backend already implements, and
// widening it would mean shipping half-written Supabase methods. `ops` is a
// separate in-memory store with the same shape discipline, joined to the
// DataAPI by student email.
// ---------------------------------------------------------------------------

export type Grade = 9 | 10 | 11 | 12;

/** An elected/appointed position. Empty for a rank-and-file student. */
export type OfficerRole =
  | "ASB President" | "ASB Vice President" | "ASB Secretary" | "ASB Treasurer"
  | "Class President" | "Class Vice President" | "Class Secretary" | "Class Treasurer"
  | "Commissioner" | "Club Officer";

export interface StudentRecord {
  email: string;
  name: string;
  grade: Grade;
  /** Which ASB/leadership period they're enrolled in, if any. */
  period: number | null;
  officerRole: OfficerRole | null;
  /** Class year the officer role belongs to, e.g. 2027 for the junior class. */
  officerClass: number | null;
  clubs: string[];
  phone?: string | null;
  createdAt: string;
  /** Set by the roster editor; students never see it. */
  notes?: string | null;
}

export interface StaffRecord {
  email: string;
  name: string;
  /** What they cover — "Athletics", "Front office", "Custodial". Free text on purpose. */
  department: string;
}

/** A block of hours credited to an adult (chaperone, coach, advisor). Staff hours are a flat count, never a semester goal. */
export interface StaffHoursEntry {
  id: string;
  staffEmail: string;
  staffName: string;
  hours: number;
  note: string;
  createdBy: string;
  createdAt: string;
}

export type ResetStatus = "pending" | "approved" | "denied";

export interface PasswordReset {
  id: string;
  studentEmail: string;
  studentName: string;
  reason: string;
  status: ResetStatus;
  requestedAt: string;
  decidedAt?: string | null;
  decidedBy?: string | null;
  /** The note actually sent to the student on approve/deny. */
  message?: string | null;
}

export type TaskStatus = "unassigned" | "offered" | "accepted" | "declined" | "done";

export interface AsbTask {
  id: string;
  title: string;
  detail: string;
  /** The day this needs to be done — the unit Mr. Pham actually plans in. */
  dueOn: string; // yyyy-MM-dd
  assigneeEmails: string[];
  /** Group name when delegated to a whole group rather than named people. */
  groupId?: string | null;
  status: TaskStatus;
  createdBy: string;
  createdAt: string;
  acceptedBy: string[];
  declinedBy: string[];
  completedAt?: string | null;
  completedBy?: string | null;
  /** Optional link back to the event this task serves. */
  opportunityId?: string | null;
}

export interface MessageGroup {
  id: string;
  name: string;
  /** Emails. Mr. Pham is not in every group — that's the point of the design. */
  memberEmails: string[];
  createdBy: string;
  createdAt: string;
  /** "class", "club", "committee", "dm" — drives the icon and the default membership rule. */
  kind: "class" | "club" | "committee" | "dm";
}

export interface Message {
  id: string;
  groupId: string;
  authorEmail: string;
  authorName: string;
  body: string;
  createdAt: string;
  /** Set when a message was sent from one of Gatsby's suggested replies. */
  viaSuggestion?: boolean;
}

export type PaperworkKind = "rpo" | "fundraiser" | "activation" | "transfer";
export type PaperworkStatus = "draft" | "submitted" | "approved" | "tabled" | "rejected" | "completed";

/** One row of ASB paperwork — the thing that today lives only as prose inside a meeting-minutes doc. */
export interface PaperworkItem {
  id: string;
  kind: PaperworkKind;
  club: string;
  summary: string;
  amount?: number | null;
  status: PaperworkStatus;
  meetingNumber?: number | null;
  meetingDate?: string | null;
  asbLabel?: string | null;
  poNumber?: string | null;
  tabledReason?: string | null;
  submittedBy: string;
  createdAt: string;
  /** Where the authoritative copy lives in Drive. Google stays the editor. */
  sourceUrl?: string | null;
}

export interface MeetingRecord {
  id: string;
  number: number;
  date: string; // yyyy-MM-dd
  location: string;
  present: string[];
  absent: string[];
  advisor: string;
  counts: { activations: number; rpos: number; fundraisers: number; transfers: number; tabled: number };
  docUrl?: string | null;
}

/** Recurrence for opportunities that repeat — "every Tuesday until Oct 30". */
export interface Recurrence {
  /** 0 = Sunday. */
  weekdays: number[];
  untilDate: string; // yyyy-MM-dd, inclusive
}

// ---------------------------------------------------------------------------
// Accounts & sign-in.
//
// Two kinds of people use this site:
//   student — creates their own account with a password, sees their own hours
//   staff   — enters the shared staff code, gets the admin dashboard
// Passwords are salted + scrypt-hashed; we never store the plaintext.

export type AccountRole = "student" | "staff";

export interface Account {
  id: string;
  email: string;      // lowercase, unique
  name: string;       // full name as it appears on hours
  role: AccountRole;
  passwordHash: string;
  /** Set when Mr. Pham approves a reset — the student picks a new password next sign-in. */
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

/** A student forgot their password. Shows up on Mr. Pham's dashboard as yay/nay. */
export interface PasswordResetRequest {
  id: string;
  email: string;
  name: string;
  status: ResetStatus;
  requestedAt: string;
  decidedAt?: string | null;
  decidedBy?: string | null;
  /** One-time code Pham reads out to the student once he approves. */
  tempPassword?: string | null;
}
