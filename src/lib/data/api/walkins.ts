import type { ResolvedSignup } from "../../types";

/** One roster row as the check-in search shows it. */
export type RosterMatch = { email: string; studentId: string; name: string; gradeLevel: number | null };

export interface WalkInsAPI {
  /** Read-only roster search by name or student ID, case-insensitive. Under
   *  3 characters returns []; at most `limit` (default 10) active students. */
  searchRoster(query: string, limit?: number): Promise<RosterMatch[]>;
  /** Check a student in at an event: creates their signup if they have none,
   *  then marks it attended (hours land on the ledger). `created` says which.
   *  A full event is a 409 DataRejection "Event is full"; no capacity override. */
  addWalkIn(input: { opportunityId: string; studentEmail: string; actor: string }): Promise<{ signup: ResolvedSignup; created: boolean }>;
}
