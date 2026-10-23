// Pure model for the staff LTA grid (#152): tables x weeks of the current term.
import { termRangeOf, weekKeyOf } from "@/lib/data/core/tables";

const DAY_MS = 86_400_000;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** Mondays from the term's first Monday through the week holding `today`. Never empty. */
export function termWeeks(today: string): string[] {
  const current = weekKeyOf(today);
  const { from } = termRangeOf(today);
  const weeks: string[] = [];
  for (let w = weekKeyOf(addDays(from, 6)); w <= current; w = addDays(w, 7)) {
    if (w >= from) weeks.push(w);
  }
  return weeks.length ? weeks : [current];
}

export interface LtaGridRow {
  tableId: string;
  cells: { weekKey: string; done: boolean }[];
}

export function buildLtaGrid(
  tables: readonly { id: string }[],
  records: readonly { tableId: string; weekStart: string }[],
  weeks: readonly string[],
): LtaGridRow[] {
  const done = new Set(records.map((r) => `${r.tableId}|${r.weekStart}`));
  return tables.map(({ id }) => ({
    tableId: id,
    cells: weeks.map((weekKey) => ({ weekKey, done: done.has(`${id}|${weekKey}`) })),
  }));
}
