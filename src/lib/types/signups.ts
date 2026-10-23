import type { Opportunity } from "./opportunities";

export type SignupState = "active" | "cancelled_self" | "removed_admin";

export interface Signup {
  id: string;
  opportunityId: string;
  studentEmail: string;
  studentName: string; // canonical full name from the signed-in account
  state: SignupState;
  attended: boolean | null; // null until an admin confirms attendance
  createdAt: string; // click order — decides confirmed vs waitlist
  stateChangedBy?: string | null;
  stateReason?: string | null;
  /** One plain line the student adds after a shift (max 280). Null until written. */
  reflection?: string | null;
  reflectedAt?: string | null;
  /** Mock only: when it left active (mirrors signups.cancelled_at). */
  cancelledAt?: string | null;
  /** Mock backend only: stored slot and insertion order, mirroring migration
   *  0031 (signups.slot, signups.seq). Optional so Supabase rows need not set them. */
  slot?: "confirmed" | "waitlist";
  seq?: number;
  /** Mock backend only: mirrors signups.checkin_device (0052). Never mapped from Supabase rows. */
  checkinDevice?: string | null;
  clientRequestId?: string;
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
