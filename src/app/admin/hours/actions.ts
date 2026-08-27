"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/data";
import { requireStaff } from "@/lib/auth";
import type { ActionResult } from "@/app/admin/actions";
import type { HoursEntry } from "@/lib/types";

export async function adjustHoursAction(
  studentEmail: string,
  studentName: string,
  hours: number,
  note: string,
): Promise<ActionResult<HoursEntry>> {
  try {
    const session = await requireStaff();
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
