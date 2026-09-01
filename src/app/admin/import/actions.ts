"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { revalidatePublicBoards } from "@/lib/data/public-cache";
import { revalidateAdminReads } from "@/lib/data/admin-cache";
import type { ActionResult } from "@/app/admin/actions";

/** Loading 77 real students' and 84 real staff's names/emails — and their
 *  historical hours — into the live backend is a one-time, hard-to-undo
 *  bulk write, so it's gated the same way password resets and role changes
 *  are: super-admin only, not every staff member. */
async function requireAdmin() {
  const session = await getSession();
  if (!session?.isAdmin) throw new Error("Only an ASB admin can import the roster.");
  return session;
}

export type ImportRosterResult = Awaited<ReturnType<typeof db.importRoster>>;

export async function importRosterAction(): Promise<ActionResult<ImportRosterResult>> {
  try {
    const session = await requireAdmin();
    const result = await db.importRoster(session.email);
    revalidatePath("/admin");
    revalidatePath("/admin/students");
    revalidatePath("/admin/hours");
    revalidatePath("/admin/audit");
    revalidatePath("/admin/import");
    revalidateAdminReads();
    revalidatePublicBoards();
    return { ok: true, data: result };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to import the roster." };
  }
}
