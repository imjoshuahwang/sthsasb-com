"use server";

// Student-facing mutations. Called directly from Client Components (board
// cards, the /o/[id] detail page, and /me) — Next.js handles the RPC. Every
// action re-checks the session server-side even though callers already gate
// on it, and revalidates every surface a signup count can appear on.

import { revalidatePath } from "next/cache";
import { db } from "@/lib/data";
import { revalidatePublicBoardsSwr } from "@/lib/data/public-cache";
import { getSession } from "@/lib/auth";
import { publicActionError } from "@/lib/data/errors";
import type { ResolvedSignup } from "@/lib/types";

export type SignUpResult =
  | { ok: true; signup: ResolvedSignup }
  | { ok: false; reason: "unauthenticated" }
  | { ok: false; reason: "error"; message: string };

export async function signUpForOpportunity(opportunityId: string): Promise<SignUpResult> {
  const session = await getSession();
  if (!session) return { ok: false, reason: "unauthenticated" };

  try {
    const signup = await db.signUp({
      opportunityId,
      studentEmail: session.email,
    });
    revalidatePath(`/o/${opportunityId}`);
    revalidatePath("/me");
    revalidatePublicBoardsSwr();
    return { ok: true, signup };
  } catch (err) {
    return { ok: false, reason: "error", message: publicActionError(err, "Couldn't sign you up.") };
  }
}

export async function moveMySignup(fromSignupId: string, opportunityId: string): Promise<SignUpResult> {
  const session = await getSession();
  if (!session) return { ok: false, reason: "unauthenticated" };
  try {
    const source = (await db.listSignupsForStudent(session.email)).find((s) => s.id === fromSignupId);
    if (!source) return { ok: false, reason: "error", message: "That signup is no longer yours to move." };
    const signup = await db.signUp({ opportunityId, studentEmail: session.email, fromSignupId });
    revalidatePath(`/o/${source.opportunityId}`);
    revalidatePath(`/o/${opportunityId}`);
    revalidatePath("/me");
    revalidatePublicBoardsSwr();
    return { ok: true, signup };
  } catch (err) {
    return { ok: false, reason: "error", message: publicActionError(err, "Couldn't move that signup.") };
  }
}

export type CancelResult = { ok: true } | { ok: false; message: string };

export async function cancelMySignup(signupId: string, opportunityId: string): Promise<CancelResult> {
  const session = await getSession();
  if (!session) return { ok: false, message: "You're not signed in." };

  try {
    await db.cancelSignup({ signupId, actor: session.email, asAdmin: false });
    revalidatePath(`/o/${opportunityId}`);
    revalidatePath("/me");
    revalidatePublicBoardsSwr();
    return { ok: true };
  } catch (err) {
    return { ok: false, message: publicActionError(err, "Couldn't cancel that signup.") };
  }
}

/** Marks the signed-in student's notifications read (#155). Own email only, from the session. */
export async function markMyNotificationsRead(): Promise<void> {
  const session = await getSession();
  if (!session) return;
  try {
    await db.markNotificationsRead(session.email);
    revalidatePath("/", "layout");
  } catch {
    // Best effort: the badge simply stays until the next open.
  }
}

export type ReflectionResult = { ok: true; reflection: string | null } | { ok: false; message: string };

/** The student's own one-line note on a shift they attended. Session email only;
 *  GZ022-24 rejections (not attended, window closed, too long) reach the caller as their friendly text. */
export async function saveShiftReflection(signupId: string, text: string): Promise<ReflectionResult> {
  const session = await getSession();
  if (!session) return { ok: false, message: "You're not signed in." };

  try {
    const r = await db.setReflection({ signupId, studentEmail: session.email, text });
    revalidatePath("/me");
    return { ok: true, reflection: r.reflection };
  } catch (err) {
    return { ok: false, message: publicActionError(err, "Couldn't save that.") };
  }
}

/** Crew members only: the backend rejects anyone else with a friendly sentence
 *  (crewRejection / rosterRejection are DataRejections, so publicActionError
 *  passes them through). Hours credit through the normal signUp + attendance path. */
export async function checkInCrewPracticeAction(opportunityId: string): Promise<SignUpResult> {
  const session = await getSession();
  if (!session) return { ok: false, reason: "unauthenticated" };

  try {
    const signup = await db.checkInCrewPractice({
      opportunityId,
      studentEmail: session.email,
      actor: session.email,
    });
    revalidatePath(`/o/${opportunityId}`);
    revalidatePath("/me");
    revalidatePublicBoardsSwr();
    return { ok: true, signup };
  } catch (err) {
    return { ok: false, reason: "error", message: publicActionError(err, "Couldn't check you in.") };
  }
}
