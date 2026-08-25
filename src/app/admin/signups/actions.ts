"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import type { ActionResult } from "@/app/admin/actions";

async function requireAdmin() {
  const session = await getSession();
  if (!session?.isAdmin) throw new Error("Not signed in as an admin.");
  return session;
}

export async function setAttendanceAction(
  signupId: string,
  attended: boolean,
): Promise<ActionResult> {
  try {
    const session = await requireAdmin();
    await db.setAttendance({ signupId, attended, actor: session.email });
    revalidatePath("/admin/signups");
    revalidatePath("/admin/hours");
    revalidatePath("/admin/audit");
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to update attendance." };
  }
}

export async function removeSignupAction(
  signupId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    const session = await requireAdmin();
    await db.cancelSignup({ signupId, actor: session.email, asAdmin: true, reason });
    revalidatePath("/admin/signups");
    revalidatePath("/admin/audit");
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to remove signup." };
  }
}
