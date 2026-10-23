import type { AsbTable, LtaRecord, MyTable, TablesAPI } from "../api/tables";
import { pacificToday } from "../core";
import { computeTableStandings, tableLeaderboardVisibleOf } from "../core/table-standings";
import { calendarDb } from "./calendar";
import { summarizeTables, tableRejection, validateTableName, validateWeekKey, weekKeyOf } from "../core/tables";
import { id, log, store, type Store } from "./store";

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const norm = (email: string) => email.trim().toLowerCase();

function requireActor(actor: string) {
  if (!actor?.trim()) throw tableRejection("GZ190");
}

function requireTable(s: Store, tableId: string) {
  const t = s.asbTables.find((x) => x.id === tableId);
  if (!t) throw tableRejection("GZ191");
  return t;
}

/** Roster display name: preferred (or first) name + last name, as the 0030 generated column. */
function nameOf(s: Store, email: string): string {
  const r = s.roster.get(email);
  if (!r) return email;
  return `${r.preferredName?.trim() || r.firstName} ${r.lastName}`;
}

function view(s: Store, tableId: string): AsbTable {
  const t = requireTable(s, tableId);
  const members = s.tableMembers
    .filter((m) => m.tableId === tableId)
    .map((m) => ({ email: m.email, name: nameOf(s, m.email) }))
    .sort(byName);
  return { id: t.id, name: t.name, members };
}

const nameTaken = (s: Store, name: string, exceptId?: string) =>
  s.asbTables.some((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase());

export const tablesDb: TablesAPI = {
  async listTables() {
    const s = store();
    return s.asbTables.map((t) => view(s, t.id)).sort(byName);
  },
  async listTableSummaries(today = pacificToday()) {
    const s = store();
    return summarizeTables(s.asbTables, s.ltaRecords, today);
  },
  async createTable({ name, actor }) {
    const s = store();
    const clean = validateTableName(name);
    requireActor(actor);
    if (nameTaken(s, clean)) throw tableRejection("GZ192");
    const t = { id: id(s, "tb"), name: clean };
    s.asbTables.push(t);
    log(s, actor, "tables.create", "asb_table", t.id, `Created table ${clean}`);
    return view(s, t.id);
  },
  async renameTable({ id: tableId, name, actor }) {
    const s = store();
    const clean = validateTableName(name);
    requireActor(actor);
    const t = requireTable(s, tableId);
    if (nameTaken(s, clean, tableId)) throw tableRejection("GZ192");
    t.name = clean;
    log(s, actor, "tables.rename", "asb_table", tableId, `Renamed table to ${clean}`);
    return view(s, tableId);
  },
  async deleteTable({ id: tableId, actor }) {
    const s = store();
    requireActor(actor);
    const t = requireTable(s, tableId);
    s.asbTables = s.asbTables.filter((x) => x.id !== tableId);
    s.tableMembers = s.tableMembers.filter((m) => m.tableId !== tableId);
    s.ltaRecords = s.ltaRecords.filter((r) => r.tableId !== tableId);
    s.ltaRota = s.ltaRota.filter((r) => r.tableId !== tableId);
    log(s, actor, "tables.delete", "asb_table", tableId, `Deleted table ${t.name}`);
  },
  async addTableMember({ tableId, studentEmail, actor }) {
    const s = store();
    requireActor(actor);
    requireTable(s, tableId);
    const email = norm(studentEmail);
    if (!s.roster.has(email)) throw tableRejection("GZ194");
    if (s.tableMembers.some((m) => m.email === email)) throw tableRejection("GZ193");
    s.tableMembers.push({ tableId, email });
    log(s, actor, "tables.add_member", "asb_table", tableId, `Added ${email}`);
    return view(s, tableId);
  },
  async removeTableMember({ tableId, studentEmail, actor }) {
    const s = store();
    requireActor(actor);
    requireTable(s, tableId);
    const email = norm(studentEmail);
    s.tableMembers = s.tableMembers.filter((m) => !(m.tableId === tableId && m.email === email));
    log(s, actor, "tables.remove_member", "asb_table", tableId, `Removed ${email}`);
    return view(s, tableId);
  },
  async listLtaRecords(fromWeek, toWeek) {
    validateWeekKey(fromWeek);
    validateWeekKey(toWeek);
    return store()
      .ltaRecords.filter((r) => r.weekStart >= fromWeek && r.weekStart <= toWeek)
      .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
      .map((r): LtaRecord => ({ ...r }));
  },
  async setLtaStatus({ tableId, weekKey, done, actor }) {
    const s = store();
    requireActor(actor);
    requireTable(s, tableId);
    validateWeekKey(weekKey);
    const existing = s.ltaRecords.find((r) => r.tableId === tableId && r.weekStart === weekKey);
    if (done && !existing) s.ltaRecords.push({ tableId, weekStart: weekKey, markedBy: actor, markedAt: new Date().toISOString() });
    if (!done) s.ltaRecords = s.ltaRecords.filter((r) => r !== existing);
    log(s, actor, "tables.set_lta", "asb_table", tableId, `${done ? "Marked LTA done for" : "Cleared LTA for"} week ${weekKey}`);
    if (!done) return null;
    const saved = s.ltaRecords.find((r) => r.tableId === tableId && r.weekStart === weekKey)!;
    return { ...saved };
  },
  async getTableStandings({ today = pacificToday() } = {}) {
    const s = store();
    return {
      leaderboardVisible: tableLeaderboardVisibleOf(await calendarDb.getSettings()),
      rows: computeTableStandings(s.asbTables, s.ltaRecords, today),
    };
  },
  async getTableLeaderboardVisible() {
    return tableLeaderboardVisibleOf(await calendarDb.getSettings());
  },
  async setTableLeaderboardVisible({ visible, actor }) {
    await calendarDb.setSetting({ key: "table_leaderboard_visible", value: visible, actor });
  },
  async getMyTable(email, weekKey = weekKeyOf(pacificToday())): Promise<MyTable | null> {
    const s = store();
    const key = norm(email);
    const m = s.tableMembers.find((x) => x.email === key);
    if (!m) return null;
    const t = view(s, m.tableId);
    return {
      id: t.id,
      name: t.name,
      memberNames: t.members.map((x) => x.name),
      doneThisWeek: s.ltaRecords.some((r) => r.tableId === t.id && r.weekStart === weekKey),
    };
  },
};
