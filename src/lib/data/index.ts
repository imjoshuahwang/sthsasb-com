// The single data interface for sthsasb.com. Server-side only.
// DATA_BACKEND=supabase switches the implementation; shapes never change.

import type {
  Account, AccountRole, AuditEvent, ClubSubmission, HoursEntry, Leaderboard, Opportunity,
  OpportunityWithCounts, PasswordResetRequest, ResolvedSignup,
} from "../types";
import { mockDb } from "./mock";
import { supabaseDb } from "./supabase";

export interface DataAPI {
  // --- Events -------------------------------------------------------------
  listOpportunities(opts?: { includeHidden?: boolean }): Promise<OpportunityWithCounts[]>;
  getOpportunity(id: string): Promise<OpportunityWithCounts | null>;
  createOpportunity(input: Omit<Opportunity, "id" | "createdAt">): Promise<Opportunity>;
  updateOpportunity(id: string, patch: Partial<Opportunity>, actor: string): Promise<Opportunity>;
  deleteOpportunity(id: string, actor: string): Promise<void>;

  // --- Signups ------------------------------------------------------------
  signUp(input: {
    opportunityId: string; studentEmail: string; studentName: string; wantsReminder?: boolean;
  }): Promise<ResolvedSignup>;
  cancelSignup(input: { signupId: string; actor: string; asAdmin?: boolean; reason?: string }): Promise<void>;
  listSignups(opportunityId: string): Promise<ResolvedSignup[]>;
  listSignupsForStudent(studentEmail: string): Promise<(ResolvedSignup & { opportunity: Opportunity })[]>;
  setAttendance(input: { signupId: string; attended: boolean; actor: string }): Promise<void>;

  // --- Hours --------------------------------------------------------------
  // Hours DO NOT carry over between semesters. Callers pass a semester window
  // (see src/lib/semester.ts); omitting it means all-time.
  getHours(studentEmail: string, window?: { startsAt: string; endsAt: string }):
    Promise<{ entries: HoursEntry[]; total: number }>;
  /** Every known student with their total for the given window. */
  listStudents(window?: { startsAt: string; endsAt: string }):
    Promise<{ email: string; name: string; totalHours: number }[]>;
  adjustHours(input: {
    studentEmail: string; studentName: string; hours: number; note?: string; actor: string;
    occurredAt?: string;
  }): Promise<HoursEntry>;
  leaderboard(window?: { startsAt: string; endsAt: string }): Promise<Leaderboard>;
  /** Dates of every hours entry — used to list which semesters have data. */
  listHoursDates(): Promise<string[]>;

  // --- Accounts -----------------------------------------------------------
  getAccount(email: string): Promise<Account | null>;
  createAccount(input: {
    email: string; name: string; role: AccountRole; passwordHash: string;
  }): Promise<Account>;
  updateAccount(email: string, patch: Partial<Omit<Account, "id" | "email">>): Promise<Account>;
  listAccounts(role?: AccountRole): Promise<Account[]>;

  // --- Password resets (Pham approves or denies) --------------------------
  createResetRequest(input: { email: string; name: string }): Promise<PasswordResetRequest>;
  listResetRequests(status?: PasswordResetRequest["status"]): Promise<PasswordResetRequest[]>;
  decideResetRequest(input: {
    id: string; approve: boolean; actor: string; tempPassword?: string; passwordHash?: string;
  }): Promise<PasswordResetRequest>;

  // --- Club submissions (read-only) --------------------------------------
  // The club registration form itself is gone, but the paperwork screen still
  // reads the filed submissions to work out which clubs are activated.
  listClubForms(): Promise<ClubSubmission[]>;

  // --- Audit --------------------------------------------------------------
  listAudit(limit?: number): Promise<AuditEvent[]>;
}

export const db: DataAPI = process.env.DATA_BACKEND === "supabase" ? supabaseDb : mockDb;

/** "Joshua Hwang" -> "Joshua H." — the only form a name takes on any public surface. */
export function displayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}
