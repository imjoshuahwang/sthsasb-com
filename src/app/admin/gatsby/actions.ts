"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import type { ActionResult } from "@/app/admin/actions";
import type { AsbMessage, AsbTask, PaperworkItem, PaperworkState, TaskStage } from "@/lib/types";

async function staff() {
  const session = await getSession();
  if (!session?.isStaff) throw new Error("Not signed in as ASB staff.");
  return session;
}

function refresh() {
  revalidatePath("/admin/gatsby");
  revalidatePath("/admin/audit");
}

export async function createGatsbyTask(input: { title: string; assignee?: string; event?: string }): Promise<ActionResult<AsbTask>> {
  try {
    const session = await staff();
    const values = z.object({ title: z.string().trim().min(1).max(240), assignee: z.string().trim().max(160).optional(), event: z.string().trim().max(120).optional() }).parse(input);
    const task = await db.createTask({ title: values.title, assignee: values.assignee || null, event: values.event || null, stage: "backlog", createdBy: session.email });
    refresh();
    return { ok: true, data: task };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not create task." }; }
}

export async function moveGatsbyTask(id: string, stage: TaskStage): Promise<ActionResult<AsbTask>> {
  try {
    const session = await staff();
    const task = await db.updateTaskStage(id, z.enum(["backlog", "in_progress", "review", "completed"]).parse(stage), session.email);
    refresh();
    return { ok: true, data: task };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not update task." }; }
}

export async function sendGatsbyMessage(channel: AsbMessage["channel"], body: string): Promise<ActionResult<AsbMessage>> {
  try {
    const session = await staff();
    const message = await db.sendMessage({ channel: z.enum(["mr-pham", "homecoming", "rallies", "fundraisers"]).parse(channel), body: z.string().trim().min(1).max(4000).parse(body), author: session.name });
    refresh();
    return { ok: true, data: message };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not send message." }; }
}

export async function createGatsbyPaperwork(input: { title: string; type: string; driveUrl?: string }): Promise<ActionResult<PaperworkItem>> {
  try {
    const session = await staff();
    const values = z.object({ title: z.string().trim().min(1).max(240), type: z.string().trim().min(1).max(120), driveUrl: z.string().url().optional().or(z.literal("")) }).parse(input);
    const item = await db.createPaperwork({ title: values.title, type: values.type, driveUrl: values.driveUrl || null, state: "draft", createdBy: session.email });
    refresh();
    return { ok: true, data: item };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not file paperwork." }; }
}

export async function moveGatsbyPaperwork(id: string, state: PaperworkState): Promise<ActionResult<PaperworkItem>> {
  try {
    const session = await staff();
    const item = await db.updatePaperworkState(id, z.enum(["draft", "submitted", "under_review", "approved", "tabled", "rejected", "completed"]).parse(state), session.email);
    refresh();
    return { ok: true, data: item };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not update paperwork." }; }
}
