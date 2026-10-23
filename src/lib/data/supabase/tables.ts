import type { AsbTable, LtaRecord, MyTable, TablesAPI, TableMember } from "../api/tables";
import { pacificToday } from "../core";
import { computeTableStandings, tableLeaderboardVisibleOf } from "../core/table-standings";
import { summarizeTables, tableRejection, termRangeOf, validateTableName, validateWeekKey, weekKeyOf, type TableErrorCode } from "../core/tables";
import { calendarDb } from "./calendar";
import { DataRejection } from "../errors";
import { client } from "./helpers";

type TableRow = { id: string; name: string };
type MemberRow = { table_id: string; student_email: string };
type RecordRow = { table_id: string; week_start: string; marked_by: string; marked_at: string };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** GZ190-194 and CHECK violations are expected refusals; anything else is a failure. */
function rejectOrThrow(what: string, error: { code?: string; message: string }): never {
  const code = error.code ?? "";
  if (/^GZ19[0-4]$/.test(code)) throw tableRejection(code as TableErrorCode);
  if (code === "23514") throw new DataRejection(400, error.message);
  throw new Error(`${what} failed: ${error.message}`);
}

async function readTables(onlyId?: string): Promise<AsbTable[]> {
  const sb = client();
  let tq = sb.from("asb_tables").select("id, name");
  if (onlyId) tq = tq.eq("id", onlyId);
  const { data: tables, error: te } = await tq.limit(1000);
  if (te) throw new Error(`asb_tables read failed: ${te.message}`);
  if (!tables?.length) return [];
  let mq = sb.from("asb_table_members").select("table_id, student_email");
  if (onlyId) mq = mq.eq("table_id", onlyId);
  const { data: members, error: me } = await mq.limit(10000);
  if (me) throw new Error(`asb_table_members read failed: ${me.message}`);
  const emails = [...new Set((members ?? []).map((m: MemberRow) => m.student_email))];
  const names = new Map<string, string>();
  if (emails.length) {
    const { data: roster, error: re } = await sb.from("roster").select("email, display_name, first_name, last_name").in("email", emails);
    if (re) throw new Error(`roster read failed: ${re.message}`);
    for (const r of roster ?? []) names.set(r.email, r.display_name ?? `${r.first_name} ${r.last_name}`.trim());
  }
  const byTable = new Map<string, TableMember[]>();
  for (const m of (members ?? []) as MemberRow[]) {
    const list = byTable.get(m.table_id) ?? [];
    list.push({ email: m.student_email, name: names.get(m.student_email) ?? m.student_email });
    byTable.set(m.table_id, list);
  }
  return (tables as TableRow[])
    .map((t) => ({ id: t.id, name: t.name, members: (byTable.get(t.id) ?? []).sort(byName) }))
    .sort(byName);
}

async function readTable(id: string): Promise<AsbTable> {
  const [table] = await readTables(id);
  if (!table) throw tableRejection("GZ191");
  return table;
}

const toRecord = (r: RecordRow): LtaRecord => ({ tableId: r.table_id, weekStart: r.week_start, markedBy: r.marked_by, markedAt: r.marked_at });

async function readRecords(from?: string, to?: string): Promise<LtaRecord[]> {
  let q = client().from("lta_records").select("table_id, week_start, marked_by, marked_at");
  if (from) q = q.gte("week_start", from);
  if (to) q = q.lte("week_start", to);
  const { data, error } = await q.order("week_start", { ascending: true }).limit(10000);
  if (error) throw new Error(`lta_records read failed: ${error.message}`);
  return (data ?? []).map(toRecord);
}

export const tablesDb: TablesAPI = {
  listTables: () => readTables(),
  async listTableSummaries(today = pacificToday()) {
    const [tables, records] = await Promise.all([readTables(), readRecords()]);
    return summarizeTables(tables, records, today);
  },
  async createTable({ name, actor }) {
    const clean = validateTableName(name);
    const { data, error } = await client().rpc("create_asb_table", { p_name: clean, p_actor: actor });
    if (error) rejectOrThrow("create_asb_table", error);
    if (typeof data !== "string") throw new Error("create_asb_table returned no id");
    return readTable(data);
  },
  async renameTable({ id, name, actor }) {
    const clean = validateTableName(name);
    const { error } = await client().rpc("rename_asb_table", { p_table_id: id, p_name: clean, p_actor: actor });
    if (error) rejectOrThrow("rename_asb_table", error);
    return readTable(id);
  },
  async deleteTable({ id, actor }) {
    const { error } = await client().rpc("delete_asb_table", { p_table_id: id, p_actor: actor });
    if (error) rejectOrThrow("delete_asb_table", error);
  },
  async addTableMember({ tableId, studentEmail, actor }) {
    const { error } = await client().rpc("add_asb_table_member", { p_table_id: tableId, p_student_email: studentEmail, p_actor: actor });
    if (error) rejectOrThrow("add_asb_table_member", error);
    return readTable(tableId);
  },
  async removeTableMember({ tableId, studentEmail, actor }) {
    const { error } = await client().rpc("remove_asb_table_member", { p_table_id: tableId, p_student_email: studentEmail, p_actor: actor });
    if (error) rejectOrThrow("remove_asb_table_member", error);
    return readTable(tableId);
  },
  async listLtaRecords(fromWeek, toWeek) {
    validateWeekKey(fromWeek);
    validateWeekKey(toWeek);
    return readRecords(fromWeek, toWeek);
  },
  async setLtaStatus({ tableId, weekKey, done, actor }) {
    validateWeekKey(weekKey);
    const { error } = await client().rpc("set_lta_status", { p_table_id: tableId, p_week_start: weekKey, p_done: done, p_actor: actor });
    if (error) rejectOrThrow("set_lta_status", error);
    if (!done) return null;
    const [saved] = await readRecords(weekKey, weekKey).then((rs) => rs.filter((r) => r.tableId === tableId));
    if (!saved) throw new Error(`set_lta_status wrote no record for ${tableId} ${weekKey}`);
    return saved;
  },
  async getTableStandings({ today = pacificToday() } = {}) {
    const [tables, records, settings] = await Promise.all([readTables(), readRecords(weekKeyOf(termRangeOf(today).from)), calendarDb.getSettings()]);
    return { leaderboardVisible: tableLeaderboardVisibleOf(settings), rows: computeTableStandings(tables, records, today) };
  },
  async getTableLeaderboardVisible() {
    return tableLeaderboardVisibleOf(await calendarDb.getSettings());
  },
  async setTableLeaderboardVisible({ visible, actor }) {
    await calendarDb.setSetting({ key: "table_leaderboard_visible", value: visible, actor });
  },
  async getMyTable(email, weekKey = weekKeyOf(pacificToday())): Promise<MyTable | null> {
    const { data, error } = await client().from("asb_table_members").select("table_id").eq("student_email", email.trim().toLowerCase()).maybeSingle();
    if (error) throw new Error(`asb_table_members read failed: ${error.message}`);
    if (!data) return null;
    const table = await readTable(data.table_id);
    const { data: rec, error: re } = await client().from("lta_records").select("table_id").eq("table_id", table.id).eq("week_start", weekKey).maybeSingle();
    if (re) throw new Error(`lta_records read failed: ${re.message}`);
    return { id: table.id, name: table.name, memberNames: table.members.map((m) => m.name), doneThisWeek: Boolean(rec) };
  },
};
