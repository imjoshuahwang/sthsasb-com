"use server";

// Student-facing mutations. Called directly from Client Components (board
// cards, the /o/[id] detail page, and /me) — Next.js handles the RPC. Every
// action re-checks the session server-side even though callers already gate
// on it, and revalidates every surface a signup count can appear on.

import { revalidatePath } from "next/cache";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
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
      studentName: session.name,
    });
    revalidatePath("/");
    revalidatePath(`/o/${opportunityId}`);
    revalidatePath("/me");
    return { ok: true, signup };
  } catch (err) {
    return { ok: false, reason: "error", message: err instanceof Error ? err.message : "Couldn't sign you up." };
  }
}

export type CancelResult = { ok: true } | { ok: false; message: string };

export async function cancelMySignup(signupId: string, opportunityId: string): Promise<CancelResult> {
  const session = await getSession();
  if (!session) return { ok: false, message: "You're not signed in." };

  try {
    await db.cancelSignup({ signupId, actor: session.email, asAdmin: false });
    revalidatePath("/");
    revalidatePath(`/o/${opportunityId}`);
    revalidatePath("/me");
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Couldn't cancel that signup." };
  }
}

// --- v2 student actions ----------------------------------------------------

export type SimpleResult = { ok: true } | { ok: false; error: string };

/** Accept or decline a task somebody delegated to you. */
export async function respondToTaskAction(taskId: string, accept: boolean): Promise<SimpleResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "You're not signed in." };
  const { ops } = await import("@/lib/data/ops");
  const task = ops.listTasks().find((t) => t.id === taskId);
  if (!task) return { ok: false, error: "That task no longer exists." };
  if (!task.assigneeEmails.includes(session.email)) {
    return { ok: false, error: "That task wasn't assigned to you." };
  }
  ops.respondToTask({ id: taskId, email: session.email, accept });
  revalidatePath("/dashboard");
  revalidatePath("/admin/tasks");
  return { ok: true };
}

/** Ask an adult to reset your password. Creates the request Mr. Pham approves or denies. */
export async function requestPasswordResetAction(email: string, name: string, reason: string): Promise<SimpleResult> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim();
  if (!cleanEmail.includes("@")) return { ok: false, error: "Enter a valid email address." };
  if (cleanName.length < 2) return { ok: false, error: "Enter your full name." };
  const { ops } = await import("@/lib/data/ops");
  const already = ops.listResets().some((r) => r.studentEmail === cleanEmail && r.status === "pending");
  if (already) return { ok: false, error: "You already have a request waiting — Mr. Pham sees it." };
  ops.requestReset({ studentEmail: cleanEmail, studentName: cleanName, reason: reason.trim() || "No reason given" });
  revalidatePath("/admin/resets");
  revalidatePath("/admin");
  return { ok: true };
}

/** Post a message into a group you're a member of. */
export async function postMessageAction(groupId: string, body: string): Promise<SimpleResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "You're not signed in." };
  const text = body.trim();
  if (!text) return { ok: false, error: "Nothing to send." };
  const { ops } = await import("@/lib/data/ops");
  const group = ops.getGroup(groupId);
  if (!group) return { ok: false, error: "That group no longer exists." };
  if (!group.memberEmails.includes(session.email) && !session.isStaff) {
    return { ok: false, error: "You're not in that group." };
  }
  ops.postMessage({
    groupId, authorEmail: session.email, authorName: session.name, body: text.slice(0, 2000),
  });
  revalidatePath("/admin/messages");
  return { ok: true };
}

/**
 * "My hours are wrong." Rather than inventing a fourth inbox, this opens (or
 * reuses) the student's direct thread with the ASB advisor and posts it there,
 * so the question, the reply and any follow-up all live in one place.
 */
export async function requestHoursReviewAction(detail: string): Promise<SimpleResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "You're not signed in." };
  const text = detail.trim();
  if (text.length < 5) return { ok: false, error: "Say which shift and roughly when." };

  const { ops } = await import("@/lib/data/ops");
  const advisor = process.env.ASB_ADVISOR_EMAIL ?? "phamma@esuhsd.org";
  const name = `${session.name} ↔ ASB`;
  const existing = ops.listGroups().find((gr) => gr.kind === "dm" && gr.memberEmails.includes(session.email));
  const group = existing ?? ops.createGroup({
    name, kind: "dm", memberEmails: [session.email, advisor], createdBy: session.email,
  });

  ops.postMessage({
    groupId: group.id,
    authorEmail: session.email,
    authorName: session.name,
    body: `Hours review request: ${text.slice(0, 1000)}`,
  });
  revalidatePath("/admin/messages");
  revalidatePath("/admin");
  return { ok: true };
}
