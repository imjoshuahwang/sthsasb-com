"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import type { ActionResult } from "@/app/admin/actions";
import type { HoursEntry } from "@/lib/types";

async function requireAdmin() {
  const session = await getSession();
  if (!session?.isAdmin) throw new Error("Not signed in as an admin.");
  return session;
}

export async function adjustHoursAction(
  studentEmail: string,
  studentName: string,
  hours: number,
  note: string,
): Promise<ActionResult<HoursEntry>> {
  try {
    const session = await requireAdmin();
    if (!Number.isFinite(hours) || hours === 0) {
      return { ok: false, error: "Enter a non-zero number of hours." };
    }
    const entry = await db.adjustHours({
      studentEmail,
      studentName,
      hours,
      note: note.trim() || undefined,
      actor: session.email,
    });
    revalidatePath("/admin/hours");
    revalidatePath("/admin/audit");
    return { ok: true, data: entry };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to adjust hours." };
  }
}
