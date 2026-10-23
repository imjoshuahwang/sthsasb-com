// Pure rules for ASB tables and the weekly LTA grid (#152). Shared by the mock
// and Supabase backends and mirrored by migration 0044. A week is its ISO
// Monday as "YYYY-MM-DD"; a record means "LTA done that week", no record means
// not run. There is no hours field anywhere: LTAs earn no hours.

import { DataRejection } from "../errors";

export const MAX_TABLE_NAME = 40;

/** Same text the 0044 RPCs raise, keyed by their SQLSTATE. */
export const TABLE_ERRORS = {
  GZ190: { status: 400, message: "An actor is required." },
  GZ191: { status: 404, message: "That table doesn't exist." },
  GZ192: { status: 409, message: "A table with that name already exists." },
  GZ193: { status: 409, message: "That student is already at a table." },
  GZ194: { status: 404, message: "That student isn't on the roster." },
} as const;
export type TableErrorCode = keyof typeof TABLE_ERRORS;

export const tableRejection = (code: TableErrorCode) => new DataRejection(TABLE_ERRORS[code].status, TABLE_ERRORS[code].message);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function isValidDay(day: unknown): day is string {
  return typeof day === "string" && DAY.test(day) && !Number.isNaN(dayMs(day)) && toDay(dayMs(day)) === day;
}

/** The ISO Monday (YYYY-MM-DD) of the week holding a local calendar date. */
export function weekKeyOf(day: string): string {
  if (!isValidDay(day)) throw new DataRejection(400, "Day must be a YYYY-MM-DD date.");
  const dow = new Date(dayMs(day)).getUTCDay(); // 0 = Sunday
  return toDay(dayMs(day) - ((dow + 6) % 7) * 86_400_000);
}

export function validateWeekKey(weekKey: unknown): asserts weekKey is string {
  if (!isValidDay(weekKey) || weekKeyOf(weekKey) !== weekKey) throw new DataRejection(400, "Week must be a Monday, YYYY-MM-DD.");
}

/** Normalized name, or a 400. Mirrors the asb_tables CHECK. */
export function validateTableName(name: unknown): string {
  const n = typeof name === "string" ? name.trim() : "";
  if (n.length < 1 || n.length > MAX_TABLE_NAME) throw new DataRejection(400, `Table name must be 1 to ${MAX_TABLE_NAME} characters.`);
  return n;
}

/** The semester holding a date: Jul 1 - Dec 31 or Jan 1 - Jun 30 (inclusive). */
export function termRangeOf(day: string): { from: string; to: string } {
  const y = day.slice(0, 4);
  return Number(day.slice(5, 7)) >= 7 ? { from: `${y}-07-01`, to: `${y}-12-31` } : { from: `${y}-01-01`, to: `${y}-06-30` };
}

/** Last weekday an LTA can still be done on time (1 = Mon ... 5 = Fri). A week reads Overdue from the day after, school-local. */
export const LTA_OVERDUE_AFTER_WEEKDAY = 5;

/** True once `today` (a school-local date) is past the end-of-week cutoff of the week keyed `weekKey`. */
export function ltaOverdue(weekKey: string, today: string): boolean {
  return dayMs(today) > dayMs(weekKey) + (LTA_OVERDUE_AFTER_WEEKDAY - 1) * 86_400_000;
}

export interface TableSummary {
  tableId: string;
  /** Week key (Monday) of the latest LTA done, or null if never. */
  lastLta: string | null;
  /** Weeks done within the current semester. */
  doneThisTerm: number;
  /** No LTA done in the current week and its Friday cutoff has passed. */
  overdue: boolean;
}

export function summarizeTables(
  tables: readonly { id: string }[],
  records: readonly { tableId: string; weekStart: string }[],
  today: string,
): TableSummary[] {
  const week = weekKeyOf(today);
  const term = termRangeOf(today);
  return tables.map(({ id }) => {
    const mine = records.filter((r) => r.tableId === id).map((r) => r.weekStart);
    return {
      tableId: id,
      lastLta: mine.reduce<string | null>((a, w) => (a === null || w > a ? w : a), null),
      doneThisTerm: mine.filter((w) => w >= term.from && w <= term.to).length,
      overdue: !mine.includes(week) && ltaOverdue(week, today),
    };
  });
}
