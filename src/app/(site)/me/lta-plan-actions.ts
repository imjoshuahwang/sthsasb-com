"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { publicActionError } from "@/lib/data/errors";
import type { LtaPlan } from "@/lib/data/core/lta-plan";

export type PlanResult = { ok: true } | { ok: false; error: string };

export async function saveLtaPlanAction(input: { tableId: string; weekStart: string; plan: Partial<LtaPlan> }): Promise<PlanResult> {
  try {
    const session = await getSession();
    if (!session) return { ok: false, error: "You're not signed in." };
    await db.setLtaPlan({ ...input, actorEmail: session.email });
    revalidatePath("/me");
    revalidatePath("/admin/tables");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Couldn't save the LTA plan.") };
  }
}

export async function saveLtaRecapAction(input: { tableId: string; weekStart: string; recap: string[] }): Promise<PlanResult> {
  try {
    const session = await getSession();
    if (!session) return { ok: false, error: "You're not signed in." };
    await db.setLtaRecap({ ...input, actorEmail: session.email });
    revalidatePath("/me");
    revalidatePath("/admin/tables");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Couldn't save the LTA recap.") };
  }
}
