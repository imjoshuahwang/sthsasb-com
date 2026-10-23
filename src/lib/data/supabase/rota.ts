import type { RotaAPI } from "../api/rota";
import { pacificToday } from "../core";
import { generateLtaSlots, ltaRotaRejection, nextLtaSlot, validateSkipDay, validateSkipReason, validateWeekKey, type LtaRotaErrorCode } from "../core/lta-rota";
import { weekKeyOf } from "../core/tables";
import { DataRejection } from "../errors";
import { client } from "./helpers";

/** GZ190/191/195 and CHECK violations are expected refusals; anything else is a failure. */
function rejectOrThrow(what: string, error: { code?: string; message: string }): never {
  const code = error.code ?? "";
  if (/^GZ(190|191|195)$/.test(code)) throw ltaRotaRejection(code as LtaRotaErrorCode);
  if (code === "23514") throw new DataRejection(400, error.message);
  throw new Error(`${what} failed: ${error.message}`);
}

async function readRota(from: string, to: string) {
  const { data, error } = await client().from("lta_rota").select("week_start, table_id").gte("week_start", from).lte("week_start", to).order("week_start", { ascending: true }).limit(10000);
  if (error) throw new Error(`lta_rota read failed: ${error.message}`);
  return (data ?? []).map((r) => ({ weekStart: r.week_start, tableId: r.table_id }));
}

async function readSkips(from: string, to: string) {
  const { data, error } = await client().from("lta_skip_dates").select("day, reason, marked_by, marked_at").gte("day", from).lte("day", to).order("day", { ascending: true }).limit(10000);
  if (error) throw new Error(`lta_skip_dates read failed: ${error.message}`);
  return (data ?? []).map((d) => ({ day: d.day, reason: d.reason, markedBy: d.marked_by, markedAt: d.marked_at }));
}

async function slots(fromWeek: string, toWeek: string) {
  const to = new Date(Date.parse(`${toWeek}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
  const [rota, skips] = await Promise.all([readRota(fromWeek, toWeek), readSkips(fromWeek, to)]);
  return generateLtaSlots(rota, new Set(skips.map((d) => d.day)), fromWeek, toWeek);
}

export const rotaDb: RotaAPI = {
  async listLtaRota(fromWeek, toWeek) {
    validateWeekKey(fromWeek);
    validateWeekKey(toWeek);
    return readRota(fromWeek, toWeek);
  },
  listLtaSkipDates: (from, to) => readSkips(from, to),
  async listLtaSlots(fromWeek, toWeek) {
    validateWeekKey(fromWeek);
    validateWeekKey(toWeek);
    return slots(fromWeek, toWeek);
  },
  async setRotaTable({ weekKey, tableId, actor }) {
    validateWeekKey(weekKey);
    const { error } = await client().rpc("set_lta_rota", { p_week_start: weekKey, p_table_id: tableId, p_actor: actor });
    if (error) rejectOrThrow("set_lta_rota", error);
  },
  async setLtaSkipDate({ day, skip, reason, actor }) {
    validateSkipDay(day);
    const clean = validateSkipReason(reason);
    const { error } = await client().rpc("set_lta_skip_date", { p_day: day, p_skip: skip, p_reason: clean, p_actor: actor });
    if (error) rejectOrThrow("set_lta_skip_date", error);
  },
  async swapRotaTables({ tableA, tableB, fromWeek, actor }) {
    if (fromWeek) validateWeekKey(fromWeek);
    const { error } = await client().rpc("swap_lta_rota", { p_table_a: tableA, p_table_b: tableB, p_from_week: fromWeek ?? null, p_actor: actor });
    if (error) rejectOrThrow("swap_lta_rota", error);
  },
  async getNextLtaForMember(email, today = pacificToday()) {
    const { data, error } = await client().from("asb_table_members").select("table_id").eq("student_email", email.trim().toLowerCase()).maybeSingle();
    if (error) throw new Error(`asb_table_members read failed: ${error.message}`);
    if (!data) return null;
    return nextLtaSlot(await slots(weekKeyOf(today), "9999-12-27"), data.table_id, today);
  },
};
