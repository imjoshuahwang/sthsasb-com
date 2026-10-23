import type { LtaPlanAPI } from "../api/lta-plan";
import type { LtaPlan } from "../core/lta-plan";
import { pacificToday } from "../core";
import { entryOf, ltaPlanRejection, validateLtaPlan, validateLtaRecap, weeksInRange, type LtaPlanErrorCode } from "../core/lta-plan";
import { validateWeekKey } from "../core/lta-rota";
import { tableRejection } from "../core/tables";
import { DataRejection } from "../errors";
import type { Json } from "../database.types";
import { client } from "./helpers";
import { rotaDb } from "./rota";

type Row = { table_id: string; week_start: string; plan: Json | null; recap: Json | null; updated_by: string; updated_at: string };
const norm = (e: string) => e?.trim().toLowerCase();
function reject(error: { code?: string; message: string }): never {
  const code = error.code ?? "";
  if (/^GZ19[678]$/.test(code)) throw ltaPlanRejection(code as LtaPlanErrorCode);
  if (code === "GZ190") throw new DataRejection(400, "An actor is required.");
  if (code === "GZ191") throw tableRejection("GZ191");
  if (code === "GZ199") throw new DataRejection(404, "That table has no LTA this week.");
  if (code === "23514") throw new DataRejection(400, error.message);
  throw new Error(`set_lta_plan_card failed: ${error.message}`);
}
async function rowFor(tableId: string, weekStart: string): Promise<Row | undefined> {
  const { data, error } = await client().from("lta_plans").select("table_id, week_start, plan, recap, updated_by, updated_at")
    .eq("table_id", tableId).eq("week_start", weekStart).maybeSingle();
  if (error) throw new Error(`lta_plans read failed: ${error.message}`);
  return data ?? undefined;
}
async function readRows(fromWeek: string, toWeek: string): Promise<Row[]> {
  const { data, error } = await client().from("lta_plans").select("table_id, week_start, plan, recap, updated_by, updated_at")
    .gte("week_start", fromWeek).lte("week_start", toWeek).limit(10000);
  if (error) throw new Error(`lta_plans read failed: ${error.message}`);
  return data ?? [];
}
const asEntryRow = (r: Row | undefined) => r && ({ plan: r.plan as LtaPlan | null, recap: r.recap as string[] | null, updatedBy: r.updated_by, updatedAt: r.updated_at });
async function slotFor(tableId: string, weekStart: string) {
  validateWeekKey(weekStart);
  const slot = (await rotaDb.listLtaSlots(weekStart, weekStart))[0];
  if (!slot || slot.tableId !== tableId) throw new DataRejection(404, "That table has no LTA this week.");
  return slot;
}
async function write(tableId: string, weekStart: string, actorEmail: string, kind: "plan" | "recap", value: LtaPlan | string[] | null, today: string) {
  const { error } = await client().rpc("set_lta_plan_card", {
    p_table_id: tableId, p_week_start: weekStart, p_actor: norm(actorEmail), p_kind: kind, p_today: today,
    p_plan: kind === "plan" ? value as Json : null, p_recap: kind === "recap" ? value as Json : null,
  });
  if (error) reject(error);
}
export const ltaPlanDb: LtaPlanAPI = {
  async setLtaPlan({ tableId, weekStart, actorEmail, plan, today = pacificToday() }) {
    const clean = validateLtaPlan(plan);
    await write(tableId, weekStart, actorEmail, "plan", clean, today);
    const slot = await slotFor(tableId, weekStart);
    return entryOf(tableId, weekStart, slot.date, asEntryRow(await rowFor(tableId, weekStart)), today);
  },
  async setLtaRecap({ tableId, weekStart, actorEmail, recap, today = pacificToday() }) {
    const clean = validateLtaRecap(recap);
    await write(tableId, weekStart, actorEmail, "recap", clean, today);
    const slot = await slotFor(tableId, weekStart);
    return entryOf(tableId, weekStart, slot.date, asEntryRow(await rowFor(tableId, weekStart)), today);
  },
  async listLtaPlans({ from, to, today = pacificToday() }) {
    const weeks = weeksInRange(from, to);
    if (!weeks.length) return [];
    const [slots, rows] = await Promise.all([rotaDb.listLtaSlots(weeks[0], weeks[weeks.length - 1]), readRows(weeks[0], weeks[weeks.length - 1])]);
    return slots.filter((s) => s.date >= from && s.date <= to)
      .map((s) => entryOf(s.tableId, s.weekStart, s.date, asEntryRow(rows.find((r) => r.table_id === s.tableId && r.week_start === s.weekStart)), today));
  },
  async getLtaPlan(email, weekStart, today = pacificToday()) {
    validateWeekKey(weekStart);
    const { data, error } = await client().from("asb_table_members").select("table_id").eq("student_email", norm(email)).maybeSingle();
    if (error) throw new Error(`asb_table_members read failed: ${error.message}`);
    if (!data) return null;
    const slot = (await rotaDb.listLtaSlots(weekStart, weekStart))[0];
    if (!slot || slot.tableId !== data.table_id) return null;
    return entryOf(slot.tableId, weekStart, slot.date, asEntryRow(await rowFor(slot.tableId, weekStart)), today);
  },
};
