"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import type { ActionResult } from "@/app/admin/actions";
import type { AsbMessage } from "@/lib/types";

async function staff() {
  const session = await getSession();
  if (!session?.isStaff) throw new Error("Not signed in as ASB staff.");
  return session;
}

function refresh() {
  revalidatePath("/admin/gatsby");
  revalidatePath("/admin/audit");
}

export async function sendGatsbyMessage(channel: AsbMessage["channel"], body: string): Promise<ActionResult<AsbMessage>> {
  try {
    const session = await staff();
    const message = await db.sendMessage({ channel: z.enum(["mr-pham", "homecoming", "rallies", "fundraisers"]).parse(channel), body: z.string().trim().min(1).max(4000).parse(body), author: session.name });
    refresh();
    return { ok: true, data: message };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not send message." }; }
}
