import type { RotaAPI } from "../api/rota";
import { pacificToday } from "../core";
import { generateLtaSlots, ltaRotaRejection, nextLtaHorizon, nextLtaSlot, swapRotaWeeks, validateSkipDay, validateSkipReason, validateWeekKey } from "../core/lta-rota";
import { weekKeyOf } from "../core/tables";
import { log, store, type Store } from "./store";

function requireActor(actor: string) {
  if (!actor?.trim()) throw ltaRotaRejection("GZ190");
}

function requireTable(s: Store, tableId: string) {
  if (!s.asbTables.some((t) => t.id === tableId)) throw ltaRotaRejection("GZ191");
}

const rotaIn = (s: Store, from: string, to: string) =>
  s.ltaRota.filter((r) => r.weekStart >= from && r.weekStart <= to).sort((a, b) => a.weekStart.localeCompare(b.weekStart));

export const rotaDb: RotaAPI = {
  async listLtaRota(fromWeek, toWeek) {
    validateWeekKey(fromWeek);
    validateWeekKey(toWeek);
    return rotaIn(store(), fromWeek, toWeek).map((r) => ({ ...r }));
  },
  async listLtaSkipDates(from, to) {
    return store()
      .ltaSkipDates.filter((d) => d.day >= from && d.day <= to)
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((d) => ({ ...d }));
  },
  async listLtaSlots(fromWeek, toWeek) {
    validateWeekKey(fromWeek);
    validateWeekKey(toWeek);
    const s = store();
    return generateLtaSlots(s.ltaRota, new Set(s.ltaSkipDates.map((d) => d.day)), fromWeek, toWeek);
  },
  async setRotaTable({ weekKey, tableId, actor }) {
    const s = store();
    requireActor(actor);
    validateWeekKey(weekKey);
    if (tableId !== null) requireTable(s, tableId);
    s.ltaRota = s.ltaRota.filter((r) => r.weekStart !== weekKey);
    if (tableId !== null) s.ltaRota.push({ weekStart: weekKey, tableId });
    log(s, actor, "tables.set_rota", "lta_rota", weekKey, tableId === null ? `Cleared rota for week ${weekKey}` : `Set rota for week ${weekKey}`);
  },
  async setLtaSkipDate({ day, skip, reason, actor }) {
    const s = store();
    requireActor(actor);
    validateSkipDay(day);
    const clean = validateSkipReason(reason);
    s.ltaSkipDates = s.ltaSkipDates.filter((d) => d.day !== day);
    if (skip) s.ltaSkipDates.push({ day, reason: clean, markedBy: actor, markedAt: new Date().toISOString() });
    log(s, actor, "tables.set_skip", "lta_skip_date", day, `${skip ? "Skipped" : "Restored"} LTA day ${day}`);
  },
  async swapRotaTables({ tableA, tableB, fromWeek, actor }) {
    const s = store();
    requireActor(actor);
    if (fromWeek) validateWeekKey(fromWeek);
    if (tableA === tableB) throw ltaRotaRejection("GZ195");
    requireTable(s, tableA);
    requireTable(s, tableB);
    s.ltaRota = swapRotaWeeks(s.ltaRota, tableA, tableB, fromWeek);
    log(s, actor, "tables.swap_rota", "asb_table", tableA, `Swapped rota weeks with table ${tableB}`);
  },
  async getNextLtaForMember(email, today = pacificToday()) {
    const s = store();
    const member = s.tableMembers.find((m) => m.email === email.trim().toLowerCase());
    if (!member) return null;
    const from = weekKeyOf(today);
    const slots = generateLtaSlots(s.ltaRota, new Set(s.ltaSkipDates.map((d) => d.day)), from, nextLtaHorizon(from));
    return nextLtaSlot(slots, member.tableId, today);
  },
};
