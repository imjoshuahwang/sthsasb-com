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

/** The next `count` Mondays after the week holding `today`. */
export function upcomingWeeks(today: string, count = 8): string[] {
  const current = weekKeyOf(today);
  return Array.from({ length: count }, (_, i) => addDays(current, 7 * (i + 1)));
}

export interface LtaGridRow {
  tableId: string;
  cells: { weekKey: string; done: boolean; planned: boolean }[];
}

export function buildLtaGrid(
  tables: readonly { id: string }[],
  records: readonly { tableId: string; weekStart: string }[],
  weeks: readonly string[],
  rota: readonly { tableId: string; weekStart: string }[] = [],
): LtaGridRow[] {
  const done = new Set(records.map((r) => `${r.tableId}|${r.weekStart}`));
  const planned = new Set(rota.map((r) => `${r.tableId}|${r.weekStart}`));
  return tables.map(({ id }) => ({
    tableId: id,
    cells: weeks.map((weekKey) => ({ weekKey, done: done.has(`${id}|${weekKey}`), planned: planned.has(`${id}|${weekKey}`) })),
  }));
}

export interface RotaDay {
  day: string;
  weekday: "Tue" | "Thu";
  skipped: boolean;
}
export interface RotaRow {
  weekKey: string;
  tableId: string | null;
  days: RotaDay[];
  /** The lunch date this week's LTA runs, or null when no table is set or both days are skipped. */
  ltaDate: string | null;
}

/** One editor row per week: its table, the Tuesday/Thursday skip state, and the date the LTA lands on. */
export function buildRotaRows(
  weeks: readonly string[],
  rota: readonly { tableId: string; weekStart: string }[],
  skipDays: ReadonlySet<string>,
): RotaRow[] {
  return weeks.map((weekKey) => {
    const days: RotaDay[] = ([["Tue", 1], ["Thu", 3]] as const).map(([weekday, offset]) => {
      const day = addDays(weekKey, offset);
      return { day, weekday, skipped: skipDays.has(day) };
    });
    const tableId = rota.find((r) => r.weekStart === weekKey)?.tableId ?? null;
    return { weekKey, tableId, days, ltaDate: tableId ? (days.find((d) => !d.skipped)?.day ?? null) : null };
  });
}
