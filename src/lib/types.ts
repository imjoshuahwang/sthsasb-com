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

export interface Leaderboard {
  topEarner: { displayName: string; hours: number } | null;
  classAverage: number; // mean total across students with any hours
  top: { displayName: string; hours: number }[]; // top 5
}

export interface SessionUser {
  email: string;
  name: string;
  isAdmin: boolean;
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

export type ResetStatus = "pending" | "approved" | "denied";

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
