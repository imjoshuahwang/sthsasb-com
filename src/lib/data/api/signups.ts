import type { Opportunity, ResolvedSignup, Signup } from "../../types";

export interface SignupsAPI {
  signUp(input: {
    opportunityId: string; studentEmail: string; wantsReminder?: boolean;
    /** Idempotency key for one click intent; a repeat returns the same signup. */
    requestId?: string;
  }): Promise<ResolvedSignup>;
  cancelSignup(input: {
    signupId: string; actor: string; asAdmin?: boolean; reason?: string; studentMessage?: string;
  }): Promise<void>;
  listSignups(opportunityId: string): Promise<ResolvedSignup[]>;
  /** Active signups, slotted confirmed/waitlist, for MANY shifts in a fixed
   *  number of queries (staff Reports). Same resolution as listSignups. */
  listSignupsForOpportunities(opportunityIds: string[]): Promise<ResolvedSignup[]>;
  listSignupsForStudent(studentEmail: string): Promise<(ResolvedSignup & { opportunity: Opportunity })[]>;
  /** Fetch one signup by id regardless of state (active, cancelled, or
   *  admin-removed) — unlike listSignupsForStudent, which only returns a
   *  student's ACTIVE signups. Lets a caller (e.g. the Gatsby cancel route)
   *  tell "unknown id" apart from "not yours" apart from "already cancelled". */
  getSignup(signupId: string): Promise<Signup | null>;
  /** The student's own one-line reflection on a shift they attended (max 280, up to
   *  7 days after it ends). Blank clears it. Staff cannot call this. */
  setReflection(input: { signupId: string; studentEmail: string; text: string }): Promise<{ reflection: string | null; reflectedAt: string | null }>;
  setAttendance(input: { signupId: string; attended: boolean; actor: string }): Promise<void>;
  /** Many attendance marks as one seam (staff bulk mark and undo). Applied in
   *  order through the same guarded path as setAttendance; the first refusal
   *  stops the run and is returned as `failure`; earlier marks stay applied,
   *  `applied` counts them. Can later become a single RPC. */
  setAttendanceMany(input: { marks: { signupId: string; attended: boolean }[]; actor: string }): Promise<{ applied: number; failure?: unknown }>;
}
