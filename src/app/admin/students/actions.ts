"use server";

import { clearLoginThrottleForSupport } from "@/lib/auth/throttle";
import { verifyPassword, DUMMY_HASH } from "@/lib/auth/password";
import { db } from "@/lib/data";
import { ActionError, requireStaff, staffAction, type ActionResult } from "@/lib/actions";
import { revalidateFor } from "../revalidate";
import { isValidStudentId } from "@/lib/students";
import {
  CLASS_OFFICER_ROLES, EXEC_BOARD_ROLES, GRADE_LEVELS, OFFICER_ROLES,
  type GradeLevel, type OfficerRole, type OfficerScope,
} from "@/lib/types";

/** Student records are an operational staff surface; the acting staff member
 * is still logged on every mutation, and destructive account changes retain
 * their password confirmation. */
const guard = () => requireStaff("Only ASB staff can change student records.");
const student = <T>(fallback: string, fn: Parameters<typeof staffAction<T>>[1]) =>
  staffAction(fallback, fn, { guard });

/** Normalizes the target email and checks the account exists, so a stale or
 *  mistyped address fails loudly instead of silently writing nothing. */
async function targetAccount(email: string) {
  const normalized = email.trim().toLowerCase();
  const account = await db.getAccount(normalized);
  if (!account) throw new ActionError("No account found for that student.");
  return { normalized, account };
}

/** Confirms the ACTING admin's own password — never the target student's.
 *  Same always-run-scrypt discipline as sign-in, so response time can't leak
 *  whether the password was close. */
async function confirmOwnPassword(email: string, password: string): Promise<void> {
  const account = await db.getAccount(email);
  const ok = await verifyPassword(password, account?.passwordHash ?? DUMMY_HASH);
  if (!account || !ok) throw new ActionError("Incorrect password.");
}

/** Lean on purpose — no password. Blocks sign-in and drops the student off
 *  active rosters/leaderboard; every signup, hours entry and audit row stays
 *  exactly as it was, which is what makes it safely reversible. */
export async function deactivateStudentAction(email: string): Promise<ActionResult> {
  return student("Failed to deactivate account.", async (session) => {
    const { normalized } = await targetAccount(email);
    await db.setAccountStatus({ email: normalized, status: "deactivated", actor: session.email });
    revalidateFor("students", { email: normalized });
  });
}

/** Undoes a reversible account-status change. Always password-gated — letting
 *  a removed account back in is exactly as sensitive as removing it was. */
export async function restoreStudentAction(email: string, password: string): Promise<ActionResult> {
  return student("Failed to restore account.", async (session) => {
    await confirmOwnPassword(session.email, password);
    const { normalized } = await targetAccount(email);
    await db.setAccountStatus({ email: normalized, status: "active", actor: session.email });
    revalidateFor("students", { email: normalized });
  });
}

/** Permanent deletion for a mistaken registration. Needs the acting staff
 *  member's password AND the student's exact name. The browser disables the
 *  button until the name matches, but this repeats the check against the
 *  current account name so a crafted server-action request cannot bypass it. */
export async function permanentlyDeleteStudentAction(email: string, confirmedName: string, password: string): Promise<ActionResult> {
  return student("Failed to permanently delete student.", async (session) => {
    await confirmOwnPassword(session.email, password);
    const { normalized, account } = await targetAccount(email);
    const normalizedConfirmation = confirmedName.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    const normalizedName = account.name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    if (!normalizedConfirmation || normalizedConfirmation !== normalizedName) {
      throw new ActionError("Type the student's current name exactly to confirm deletion.");
    }
    await db.permanentlyDeleteStudent({ email: normalized, actor: session.email });
    revalidateFor("students", { email: normalized });
  });
}

export async function renameStudentAction(email: string, name: string): Promise<ActionResult> {
  return student("Failed to rename student.", async (session) => {
    const trimmed = name.trim();
    if (!trimmed) throw new ActionError("Enter a name.");
    const { normalized } = await targetAccount(email);
    await db.setAccountName({ email: normalized, name: trimmed, actor: session.email });
    revalidateFor("students", { email: normalized });
  });
}

/** Returns the new, normalized email on success so the caller can navigate
 *  the browser to the student's new URL — the old one 404s once this runs. */
export async function changeStudentEmailAction(oldEmail: string, newEmail: string): Promise<ActionResult<{ email: string }>> {
  return student("Failed to change email.", async (session) => {
    const to = newEmail.trim().toLowerCase();
    if (!to.includes("@")) throw new ActionError("Enter a valid email.");
    const { normalized: from } = await targetAccount(oldEmail);
    await db.renameStudentEmail({ oldEmail: from, newEmail: to, actor: session.email });
    revalidateFor("students", { email: from });
    revalidateFor("students", { email: to });
    return { email: to };
  });
}

export async function saveStudentProfileAction(input: {
  email: string; name: string; gradeLevel: number | null; studentId: string | null;
  asbPeriod: string | null; officerScope: OfficerScope; officerRole: OfficerRole | null;
}): Promise<ActionResult> {
  return student("Failed to save student settings.", async (session) => {
    const gradeLevel = input.gradeLevel;
    const studentId = input.studentId?.trim() || null;
    const asbPeriod = input.asbPeriod?.trim().replace(/\s+/g, " ") || null;
    if (gradeLevel !== null && !GRADE_LEVELS.includes(gradeLevel as GradeLevel)) {
      throw new ActionError("Choose a valid grade.");
    }
    if (studentId && !isValidStudentId(studentId)) throw new ActionError("Student ID must be 8 digits.");
    if (!["none", "class", "exec_board"].includes(input.officerScope)) {
      throw new ActionError("Choose a valid officer setting.");
    }
    const allowed = input.officerScope === "class" ? CLASS_OFFICER_ROLES : EXEC_BOARD_ROLES;
    if (input.officerScope !== "none" && (!input.officerRole || !OFFICER_ROLES.includes(input.officerRole) || !allowed.includes(input.officerRole))) {
      throw new ActionError("Choose an officer role for this student.");
    }
    const { normalized: email } = await targetAccount(input.email);
    await db.setStudentProfile({
      email, name: input.name.trim(), gradeLevel: gradeLevel as GradeLevel | null, studentId, asbPeriod,
      officerScope: input.officerScope, officerRole: input.officerScope === "none" ? null : input.officerRole,
      actor: session.email,
    });
    revalidateFor("students", { email });
  });
}

export async function sendStudentNoteAction(email: string, body: string): Promise<ActionResult> {
  return student("Failed to send note.", async (session) => {
    const note = body.trim();
    if (!note) throw new ActionError("Write a note before sending it.");
    const { normalized } = await targetAccount(email);
    await db.sendStudentMessage({ studentEmail: normalized, body: note, author: session.email });
    revalidateFor("students", { email: normalized });
  });
}

/** Staff-only, password-confirmed support remedy. It deliberately returns the
 * same result whether or not a bucket existed and never returns a target key,
 * so every failure here is the same ActionError. */
export async function clearLoginThrottleSupportAction(email: string, password: string): Promise<ActionResult> {
  const opaque = "Unable to clear the temporary login throttle.";
  const opaqueGuard = async () => {
    try { return await guard(); } catch { throw new ActionError(opaque); }
  };
  return staffAction(opaque, async (session) => {
    try {
      await confirmOwnPassword(session.email, password);
    } catch {
      throw new ActionError(opaque);
    }
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes("@")) throw new ActionError(opaque);
    const [signin, register] = await Promise.all([
      clearLoginThrottleForSupport("signin", normalized),
      clearLoginThrottleForSupport("register", normalized),
    ]);
    if (!signin || !register) throw new ActionError(opaque);
  }, { guard: opaqueGuard });
}
