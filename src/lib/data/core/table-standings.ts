// Pure table standings (#175): each table's LTA ring and a friendly rank by LTAs
// run (reliability, not headcount). Built on the #152 rules in ./tables.ts.
// Nothing here touches hours: LTAs earn no hours.

import { ltaOverdue, termRangeOf, weekKeyOf } from "./tables";

export interface TableStanding {
  tableId: string;
  name: string;
  /** LTAs done this term, up to the current week. */
  done: number;
  /** LTA weeks so far this term. At least `done`. */
  dueSoFar: number;
  /** done / dueSoFar in 0..1; 0 before any week is due. */
  fraction: number;
  /** 1-based by LTAs run; ties share a rank (1, 1, 3). */
  rank: number;
  /** Bottom third of the field, shown as "keep going". Never a leader, never a field-wide tie. */
  keepGoing: boolean;
}

const DAY_MS = 86_400_000;
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Whether students see the leaderboard. On unless an advisor sets the setting to exactly false. */
export const tableLeaderboardVisibleOf = (settings: { table_leaderboard_visible?: unknown }): boolean =>
  settings.table_leaderboard_visible !== false;

/** Term weeks (by Monday) whose LTA is due by `today` (school-local): every earlier week in the term, plus this one once its Friday cutoff has passed. */
export function ltaWeeksDueSoFar(today: string): number {
  const week = weekKeyOf(today);
  const { from } = termRangeOf(today);
  // First Monday on or after the term's first day.
  const first = dayMs(from) + ((8 - new Date(dayMs(from)).getUTCDay()) % 7) * DAY_MS;
  const weeks = Math.floor((dayMs(week) - first) / (7 * DAY_MS)) + 1;
  if (weeks <= 0) return 0;
  return ltaOverdue(week, today) ? weeks : weeks - 1;
}

export function computeTableStandings(
  tables: readonly { id: string; name: string }[],
  records: readonly { tableId: string; weekStart: string }[],
  today: string,
): TableStanding[] {
  const week = weekKeyOf(today);
  const { from } = termRangeOf(today);
  const due = ltaWeeksDueSoFar(today);
  const doneBy = new Map<string, number>();
  for (const r of records) if (r.weekStart >= from && r.weekStart <= week) doneBy.set(r.tableId, (doneBy.get(r.tableId) ?? 0) + 1);

  const sorted = tables
    .map((t) => ({ tableId: t.id, name: t.name, done: doneBy.get(t.id) ?? 0 }))
    .sort((a, b) => b.done - a.done || a.name.localeCompare(b.name));
  const bottom = Math.floor(sorted.length / 3);
  const cutoff = bottom > 0 ? sorted[sorted.length - bottom].done : -1;

  return sorted.map((r) => {
    const dueSoFar = Math.max(due, r.done);
    const rank = 1 + sorted.filter((o) => o.done > r.done).length;
    return {
      ...r,
      dueSoFar,
      fraction: dueSoFar === 0 ? 0 : r.done / dueSoFar,
      rank,
      keepGoing: rank > 1 && r.done <= cutoff,
    };
  });
}
