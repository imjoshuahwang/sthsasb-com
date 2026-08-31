"use server";

// Student-facing mutations. Called directly from Client Components (board
// cards, the /o/[id] detail page, and /me) — Next.js handles the RPC. Every
// action re-checks the session server-side even though callers already gate
// on it, and revalidates every surface a signup count can appear on.

import { revalidatePath } from "next/cache";
import { db } from "@/lib/data";
import { revalidatePublicOpportunities } from "@/lib/data/public-cache";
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
    revalidatePublicOpportunities();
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
    revalidatePublicOpportunities();
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Couldn't cancel that signup." };
  }
}
