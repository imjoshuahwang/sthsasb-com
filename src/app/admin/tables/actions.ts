"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/data";
import { staffAction, type ActionResult } from "@/lib/actions";
import { isValidDay, MAX_TABLE_NAME, weekKeyOf } from "@/lib/data/core/tables";
import { ltaRotaRejection, MAX_SKIP_REASON, validateSkipDay } from "@/lib/data/core/lta-rota";
import { revalidateFor } from "../revalidate";

// Tables and the weekly LTA. LTAs never credit hours, so nothing here touches
// the hours ledger. The backends re-check names, membership and the Monday
// rule; these schemas give the caller the readable sentence first.

const nameSchema = z.string().trim()
  .min(1, "Give the table a name.")
  .max(MAX_TABLE_NAME, `Table name must be 1 to ${MAX_TABLE_NAME} characters.`);
const idSchema = z.string().min(1, "Pick a table.");
const emailSchema = z.string().trim().toLowerCase().email("Pick a student.");
const weekSchema = z.string().refine((w) => isValidDay(w) && weekKeyOf(w) === w, "Week must be a Monday, YYYY-MM-DD.");

const createSchema = z.object({ name: nameSchema });
const renameSchema = z.object({ id: idSchema, name: nameSchema });
const deleteSchema = z.object({ id: idSchema });
const memberSchema = z.object({ tableId: idSchema, studentEmail: emailSchema });
const statusSchema = z.object({ tableId: idSchema, weekKey: weekSchema, done: z.boolean() });

const rotaSchema = z.object({ weekKey: weekSchema, tableId: idSchema.nullable() });
const skipDaySchema = z.string().superRefine((d, ctx) => {
  try { validateSkipDay(d); } catch (e) { ctx.addIssue({ code: "custom", message: (e as Error).message }); }
});
const skipSchema = z.object({
  day: skipDaySchema,
  skip: z.boolean(),
  reason: z.string().trim().max(MAX_SKIP_REASON, `Reason must be ${MAX_SKIP_REASON} characters or fewer.`)
    .nullish().transform((r) => r || null),
});
const swapSchema = z.object({ tableA: idSchema, tableB: idSchema, fromWeek: weekSchema.optional() })
  .refine((v) => v.tableA !== v.tableB, ltaRotaRejection("GZ195").message);

export async function createTableAction(input: z.input<typeof createSchema>): Promise<ActionResult> {
  return staffAction("Couldn't create that table.", async (session) => {
    await db.createTable({ ...createSchema.parse(input), actor: session.email });
    revalidateFor("admin");
  });
}

export async function renameTableAction(input: z.input<typeof renameSchema>): Promise<ActionResult> {
  return staffAction("Couldn't rename that table.", async (session) => {
    await db.renameTable({ ...renameSchema.parse(input), actor: session.email });
    revalidateFor("admin");
  });
}

export async function deleteTableAction(input: z.input<typeof deleteSchema>): Promise<ActionResult> {
  return staffAction("Couldn't delete that table.", async (session) => {
    await db.deleteTable({ ...deleteSchema.parse(input), actor: session.email });
    revalidateFor("admin");
  });
}

export async function addTableMemberAction(input: z.input<typeof memberSchema>): Promise<ActionResult> {
  return staffAction("Couldn't add that student.", async (session) => {
    await db.addTableMember({ ...memberSchema.parse(input), actor: session.email });
    revalidateFor("admin");
  });
}

export async function removeTableMemberAction(input: z.input<typeof memberSchema>): Promise<ActionResult> {
  return staffAction("Couldn't remove that student.", async (session) => {
    await db.removeTableMember({ ...memberSchema.parse(input), actor: session.email });
    revalidateFor("admin");
  });
}

export async function setLtaStatusAction(input: z.input<typeof statusSchema>): Promise<ActionResult> {
  return staffAction("Couldn't update that LTA.", async (session) => {
    await db.setLtaStatus({ ...statusSchema.parse(input), actor: session.email });
    revalidateFor("admin");
  });
}

// LTA rota (#173). Staff here means the advisor's side of the app, same guard
// as every action above; the data layer owns the rest of the rules.

export async function setRotaTableAction(input: z.input<typeof rotaSchema>): Promise<ActionResult> {
  return staffAction("Couldn't update the rota.", async (session) => {
    await db.setRotaTable({ ...rotaSchema.parse(input), actor: session.email });
    revalidateFor("admin");
  });
}

export async function setLtaSkipDateAction(input: z.input<typeof skipSchema>): Promise<ActionResult> {
  return staffAction("Couldn't update that skip date.", async (session) => {
    await db.setLtaSkipDate({ ...skipSchema.parse(input), actor: session.email });
    revalidateFor("admin");
  });
}

export async function swapRotaTablesAction(input: z.input<typeof swapSchema>): Promise<ActionResult> {
  return staffAction("Couldn't swap those tables.", async (session) => {
    await db.swapRotaTables({ ...swapSchema.parse(input), actor: session.email });
    revalidateFor("admin");
  });
}

export async function setTableLeaderboardVisibleAction(visible: boolean): Promise<ActionResult> {
  return staffAction("Couldn't update the table leaderboard.", async (session) => {
    await db.setTableLeaderboardVisible({ visible: z.boolean().parse(visible), actor: session.email });
    revalidatePath("/leaderboard");
    revalidatePath("/admin/tables");
  });
}
