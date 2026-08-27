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

// The hours page itself only loads listStudents(window) (totals it already
// has — no per-student query). Individual entries are fetched on demand:
// once when a row is expanded, and in bulk here for the "detailed" CSV
// export. Both still cost one db.getHours() call per student under the hood
// (no batch getHours(emails[]) exists in the frozen data layer) — but only
// when explicitly requested, never on page load. Both take the same
// semester window as the page so an expanded row never shows entries from a
// different semester than the totals column it's under.
export async function getStudentEntriesAction(
  studentEmail: string,
  window?: { startsAt: string; endsAt: string },
): Promise<ActionResult<HoursEntry[]>> {
  try {
    await requireAdmin();
    const { entries } = await db.getHours(studentEmail, window);
    return { ok: true, data: entries };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to load entries." };
  }
}

export async function getAllHoursEntriesAction(
  window?: { startsAt: string; endsAt: string },
): Promise<ActionResult<HoursEntry[]>> {
  try {
    await requireAdmin();
    const roster = await db.listStudents(window);
    const perStudent = await Promise.all(roster.map((r) => db.getHours(r.email, window)));
    return { ok: true, data: perStudent.flatMap((r) => r.entries) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to load entries." };
  }
}

export async function adjustHoursAction(
  studentEmail: string,
  studentName: string,
  hours: number,
  note: string,
  occurredAt?: string,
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
      // Lets a manual adjustment be dated into the semester it actually
      // belongs to (e.g. catching up on hours from before the reset) instead
      // of always landing in "today" — undefined means "now", same as before.
      occurredAt: occurredAt ? new Date(occurredAt).toISOString() : undefined,
    });
    revalidatePath("/admin/hours");
    revalidatePath("/admin", "layout");
    revalidatePath("/admin/audit");
    return { ok: true, data: entry };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to adjust hours." };
  }
}
