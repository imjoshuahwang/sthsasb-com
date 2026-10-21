import type { Opportunity, ResolvedSignup, Signup } from "../../types";

export interface SignupsAPI {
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
}
