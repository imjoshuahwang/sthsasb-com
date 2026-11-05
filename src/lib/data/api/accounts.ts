import type { RosterIdentity } from "../core/roster";
import type { Account, AccountStatus, GradeLevel, Role, StudentProfile, StudentSummary } from "../../types";

export interface AccountsAPI {
  getAccount(email: string): Promise<Account | null>;
  /** Fails if the email already has an account — first registration owns it. */
  bumpSessionGeneration(email: string): Promise<void>;
  createAccount(input: { email: string; name: string; passwordHash: string; role: Role }): Promise<Account>;
  /** Issues a 15-minute single-use reset code for a student, revoking any live
   *  one. codeHash is the 32-byte HMAC of the code (never the code itself). */
  issueResetCode(input: { email: string; codeHash: Uint8Array; actor: string }): Promise<{ expiresAt: string }>;
  /** Redeems a reset code and sets the new password. Rejects with one message
   *  (DataRejection 400, GZ008) for wrong, expired, used or locked-out codes. */
  redeemResetCode(input: { email: string; codeHash: Uint8Array; passwordHash: string }): Promise<void>;
  setAccountPassword(input: { email: string; passwordHash: string; actor: string }): Promise<void>;
  /** "deactivated" and "deleted" both block sign-in and drop the account off
   *  the active roster; neither touches any signup/hours/audit row, which is
   *  what makes both reversible by setting status back to "active". Callers
   *  own the password-confirmation gate — this just writes the state. */
  /** True only when a roster row has this email AND this student ID (#102).
   *  Rows with no ID on file never match. */
  matchRoster(input: { email: string; studentId: string }): Promise<boolean>;
  /** Identity for exactly the set matchRoster accepts (roster row, else an
   *  existing student profile with this ID), else null (#162). */
  rosterIdentity(input: { email: string; studentId: string }): Promise<RosterIdentity | null>;
  /** True when a roster row exists for this email (0030: the identity table
   *  every student-email FK points at). */
  hasRosterRow(email: string): Promise<boolean>;
  /** Grade used by signup_atomic, read from the active roster row. */
  getSignupGrade(email: string): Promise<{ gradeLevel: GradeLevel | null } | null>;
  /** Staff accounts awaiting admin approval, oldest first. */
  listPendingStaff(): Promise<Account[]>;
  setAccountStatus(input: { email: string; status: AccountStatus; actor: string }): Promise<void>;
  /** Permanently removes a student's account and every student-owned record.
   *  This is intentionally distinct from setAccountStatus(): it cannot be
   *  undone. The caller must verify the target's name before invoking it. */
  permanentlyDeleteStudent(input: { email: string; actor: string }): Promise<void>;
  /** Renames the login/display name — the accounts row and the students
   *  directory row both carry it, so this keeps both in sync. Does not
   *  rewrite name snapshots already frozen on old signup/hours rows. */
  setAccountName(input: { email: string; name: string; actor: string }): Promise<void>;
  /** Moves an account to a new email — the primary key everywhere a student
   *  is referenced. Updates accounts, the students directory row, and every
   *  studentEmail column across signups/hours/hours-requests/messages so
   *  nothing is orphaned under the old address. Fails if `newEmail` is
   *  already taken. */
  renameStudentEmail(input: { oldEmail: string; newEmail: string; actor: string }): Promise<void>;
  /** Every known person (from signups AND hours entries) with their total.
   *  Includes staff — callers that rank people must filter with isStudentEmail. */
  listStudents(): Promise<StudentSummary[]>;
  setStudentGrade(input: {
    email: string; name: string; gradeLevel: GradeLevel | null; actor: string;
  }): Promise<void>;
  /** The full registration-time profile (grade, student ID, ASB period,
   *  officer seat). Upsert — registration is the normal caller, but an admin
   *  correcting a typo'd student ID goes through the same method. */
  getStudentProfile(email: string): Promise<StudentProfile | null>;
  setStudentProfile(input: {
    email: string; name: string; gradeLevel: GradeLevel | null; studentId: string | null;
    asbPeriod: string | null; officerScope: StudentProfile["officerScope"];
    officerRole: StudentProfile["officerRole"]; actor: string;
  }): Promise<void>;
}
