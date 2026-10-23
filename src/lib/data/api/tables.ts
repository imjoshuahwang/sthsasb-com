import type { TableStanding } from "../core/table-standings";
import type { TableSummary } from "../core/tables";

export interface TableMember {
  email: string;
  name: string;
}

export interface AsbTable {
  id: string;
  name: string;
  /** Sorted by name. */
  members: TableMember[];
}

export interface LtaRecord {
  tableId: string;
  /** ISO Monday, "YYYY-MM-DD". */
  weekStart: string;
  markedBy: string;
  markedAt: string;
}

/** What a student sees of their own table: display names only, never emails or other tables. */
export interface MyTable {
  id: string;
  name: string;
  memberNames: string[];
  doneThisWeek: boolean;
}

export interface TablesAPI {
  /** Every table with its members, by name. */
  listTables(): Promise<AsbTable[]>;
  /** lastLta / doneThisTerm / overdue per table; `today` defaults to the Pacific date. */
  listTableSummaries(today?: string): Promise<TableSummary[]>;
  /** Rejects a bad name (400) or a taken one (409). */
  createTable(input: { name: string; actor: string }): Promise<AsbTable>;
  renameTable(input: { id: string; name: string; actor: string }): Promise<AsbTable>;
  /** Removes the table, its members and its LTA records. */
  deleteTable(input: { id: string; actor: string }): Promise<void>;
  /** One table per student: 409 if already at one, 404 if not on the roster. */
  addTableMember(input: { tableId: string; studentEmail: string; actor: string }): Promise<AsbTable>;
  removeTableMember(input: { tableId: string; studentEmail: string; actor: string }): Promise<AsbTable>;
  /** Records with fromWeek <= weekStart <= toWeek (Mondays, inclusive), oldest first. */
  listLtaRecords(fromWeek: string, toWeek: string): Promise<LtaRecord[]>;
  /** done=true marks the week (idempotent), false clears it. Null when cleared. */
  setLtaStatus(input: { tableId: string; weekKey: string; done: boolean; actor: string }): Promise<LtaRecord | null>;
  /** The student's own table, or null. `weekKey` defaults to this Pacific week. */
  getMyTable(email: string, weekKey?: string): Promise<MyTable | null>;
  /** Every table's LTA ring and rank, best first (#175). `today` defaults to the Pacific date. Rings stay even when the leaderboard is hidden. */
  getTableStandings(input?: { today?: string }): Promise<TableStandings>;
  /** The advisor setting: true unless staff hid the leaderboard. */
  getTableLeaderboardVisible(): Promise<boolean>;
  setTableLeaderboardVisible(input: { visible: boolean; actor: string }): Promise<void>;
}

export interface TableStandings {
  leaderboardVisible: boolean;
  rows: TableStanding[];
}
