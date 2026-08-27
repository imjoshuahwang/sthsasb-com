// Domain vocabulary for sthsasb.com. Every surface (student, admin, Gatsby API,
// clubs) builds against these shapes. The mock backend implements them today;
// the Supabase backend replaces it behind the same interface.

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
  source: "attendance" | "admin_manual" | "gatsby";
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

export interface SessionUser {
  email: string;
  name: string;
  isAdmin: boolean;
}
