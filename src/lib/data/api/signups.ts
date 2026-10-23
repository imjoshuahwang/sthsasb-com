import type { Opportunity, ResolvedSignup, Signup } from "../../types";

export interface SignupsAPI {
  signUp(input: {
    opportunityId: string; studentEmail: string; wantsReminder?: boolean;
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
  /** `deviceId` marks a student-initiated check-in (#186): a second student on the
   *  same device for the same shift is refused (GZ013, 409). Staff marking omits it. */
  setAttendance(input: { signupId: string; attended: boolean; actor: string; deviceId?: string | null }): Promise<void>;
  /** Staff: free a phone on one signup (shared or dead phone). Audited with the reason. */
  clearCheckinDevice(input: { signupId: string; actor: string; reason: string }): Promise<void>;
  /** Many attendance marks as one seam (staff bulk mark and undo). Applied in
   *  order through the same guarded path as setAttendance; the first refusal
   *  stops the run and is returned as `failure`; earlier marks stay applied,
   *  `applied` counts them. Can later become a single RPC. */
  setAttendanceMany(input: { marks: { signupId: string; attended: boolean }[]; actor: string }): Promise<{ applied: number; failure?: unknown }>;
}
