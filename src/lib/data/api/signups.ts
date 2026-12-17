import type { Opportunity, ResolvedSignup } from "../../types";

export interface SignupsAPI {
  signUp(input: {
    opportunityId: string; studentEmail: string;
    /** Idempotency key for one click intent; a repeat returns the same signup. */
    requestId?: string;
    /** Move this active signup to an open seat in the same event. */
    fromSignupId?: string;
  }): Promise<ResolvedSignup>;
  cancelSignup(input: {
    signupId: string; actor: string; asAdmin?: boolean; reason?: string; studentMessage?: string;
  }): Promise<void>;
  listSignups(opportunityId: string): Promise<ResolvedSignup[]>;
  /** Active signups, slotted confirmed/waitlist, for MANY shifts in a fixed
   *  number of queries (staff Reports). Same resolution as listSignups. */
  listSignupsForOpportunities(opportunityIds: string[]): Promise<ResolvedSignup[]>;
  listSignupsForStudent(studentEmail: string): Promise<(ResolvedSignup & { opportunity: Opportunity })[]>;
  /** The student's own one-line reflection on a shift they attended (max 280, up to
   *  7 days after it ends). Blank clears it. Staff cannot call this. */
  setReflection(input: { signupId: string; studentEmail: string; text: string }): Promise<{ reflection: string | null; reflectedAt: string | null }>;
  /** attended: true = present (awards hours), false = absent (staff-recorded; QR check-in refuses it), null = clear the mark.
   *  `deviceId` marks a student-initiated check-in (#186, only with attended true): a second student
   *  on the same device for the same shift is refused (GZ013, 409). Staff marking omits it. */
  setAttendance(input: { signupId: string; attended: boolean | null; actor: string; deviceId?: string | null }): Promise<void>;
  /** Staff: free a phone on one signup (shared or dead phone). Audited with the reason. */
  clearCheckinDevice(input: { signupId: string; actor: string; reason: string }): Promise<void>;
  /** Many attendance marks as one seam (staff bulk mark and undo). Applied in
   *  order through the same guarded path as setAttendance; the first refusal
   *  stops the run and is returned as `failure`; earlier marks stay applied,
   *  `applied` counts them. Can later become a single RPC. */
  setAttendanceMany(input: { marks: { signupId: string; attended: boolean | null }[]; actor: string }): Promise<{ applied: number; failure?: unknown }>;
}
