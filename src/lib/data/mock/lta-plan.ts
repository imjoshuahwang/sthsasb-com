import type { LtaPlanAPI } from "../api/lta-plan";
import { pacificToday } from "../core";
import { entryOf, ltaPlanRejection, validateLtaPlan, validateLtaRecap, weeksInRange } from "../core/lta-plan";
import { generateLtaSlots, validateWeekKey } from "../core/lta-rota";
import { tableRejection } from "../core/tables";
import { DataRejection } from "../errors";
import { log, store, type Store } from "./store";

const norm = (email: string) => email?.trim().toLowerCase();
const slotFor = (s: Store, weekStart: string) => generateLtaSlots(s.ltaRota, new Set(s.ltaSkipDates.map((d) => d.day)), weekStart, weekStart)[0];
const rowFor = (s: Store, tableId: string, weekStart: string) => s.ltaPlans.find((r) => r.tableId === tableId && r.weekStart === weekStart);
function requireSlot(s: Store, tableId: string, weekStart: string) {
  validateWeekKey(weekStart);
  if (!s.asbTables.some((t) => t.id === tableId)) throw tableRejection("GZ191");
  const slot = slotFor(s, weekStart);
  if (!slot || slot.tableId !== tableId) throw new DataRejection(404, "That table has no LTA this week.");
  return slot;
}
function requireMember(s: Store, tableId: string, email: string) {
  if (!email?.trim()) throw new DataRejection(400, "An actor is required.");
  if (!s.tableMembers.some((m) => m.tableId === tableId && m.email === norm(email))) throw ltaPlanRejection("GZ196");
}
export const ltaPlanDb: LtaPlanAPI = {
  async setLtaPlan({ tableId, weekStart, actorEmail, plan, today = pacificToday() }) {
    const s = store();
    const slot = requireSlot(s, tableId, weekStart);
    requireMember(s, tableId, actorEmail);
    if (today >= slot.date) throw ltaPlanRejection("GZ197");
    const clean = validateLtaPlan(plan);
    let row = rowFor(s, tableId, weekStart);
    if (!row) { row = { tableId, weekStart, plan: null, recap: null, updatedBy: norm(actorEmail), updatedAt: "" }; s.ltaPlans.push(row); }
    row.plan = clean; row.updatedBy = norm(actorEmail); row.updatedAt = new Date().toISOString();
    log(s, norm(actorEmail), "tables.set_plan", "lta_plan", tableId, `Set plan for week ${weekStart}`);
    return entryOf(tableId, weekStart, slot.date, row, today);
  },
  async setLtaRecap({ tableId, weekStart, actorEmail, recap, today = pacificToday() }) {
    const s = store();
    const slot = requireSlot(s, tableId, weekStart);
    requireMember(s, tableId, actorEmail);
    if (today < slot.date) throw ltaPlanRejection("GZ198");
    const clean = validateLtaRecap(recap);
    let row = rowFor(s, tableId, weekStart);
    if (!row) { row = { tableId, weekStart, plan: null, recap: null, updatedBy: norm(actorEmail), updatedAt: "" }; s.ltaPlans.push(row); }
    row.recap = clean; row.updatedBy = norm(actorEmail); row.updatedAt = new Date().toISOString();
    log(s, norm(actorEmail), "tables.set_recap", "lta_plan", tableId, `Set recap for week ${weekStart}`);
    return entryOf(tableId, weekStart, slot.date, row, today);
  },
  async listLtaPlans({ from, to, today = pacificToday() }) {
    const weeks = weeksInRange(from, to);
    if (!weeks.length) return [];
    const s = store();
    return generateLtaSlots(s.ltaRota, new Set(s.ltaSkipDates.map((d) => d.day)), weeks[0], weeks[weeks.length - 1])
      .filter((slot) => slot.date >= from && slot.date <= to)
      .map((slot) => entryOf(slot.tableId, slot.weekStart, slot.date, rowFor(s, slot.tableId, slot.weekStart), today));
  },
  async getLtaPlan(email, weekStart, today = pacificToday()) {
    validateWeekKey(weekStart);
    const s = store();
    const member = s.tableMembers.find((m) => m.email === norm(email));
    if (!member) return null;
    const slot = slotFor(s, weekStart);
    if (!slot || slot.tableId !== member.tableId) return null;
    return entryOf(member.tableId, weekStart, slot.date, rowFor(s, member.tableId, weekStart), today);
  },
};
