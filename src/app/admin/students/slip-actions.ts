"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import { staffAction, type ActionResult } from "@/lib/actions";
import { revalidateFor } from "../revalidate";

const slipSchema = z.object({ email: z.string().email(), onFile: z.boolean() });
const slipManySchema = z.object({ emails: z.array(z.string().email()).min(1).max(2000), onFile: z.boolean() });

export async function setPermissionSlipAction(input: z.infer<typeof slipSchema>): Promise<ActionResult> {
  return staffAction("Couldn't update that permission slip.", async (session) => {
    await db.setSlip({ ...slipSchema.parse(input), actor: session.email });
    revalidateFor("admin");
  });
}

export async function setPermissionSlipsAction(input: z.infer<typeof slipManySchema>): Promise<ActionResult<{ updated: number }>> {
  return staffAction("Couldn't update those permission slips.", async (session) => {
    const res = await db.setSlipMany({ ...slipManySchema.parse(input), actor: session.email });
    revalidateFor("admin");
    return res;
  });
}
