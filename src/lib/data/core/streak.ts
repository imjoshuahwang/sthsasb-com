// Forgiving "weeks in a row" (#196). Pure: no I/O, no clock. Social only, it
// never touches hours. Dates are school-local "YYYY-MM-DD" (callers convert
// instants with schoolDateOf); weeks run Monday to Sunday.

export interface StreakDay {
  day: string;
  dayType: string;
}

export interface WeeklyStreak {
  /** Weeks with at least one attended shift inside the current run. */
  weeks: number;
  /** The run is alive but the latest finished week was missed: nudge, never scold. */
  pickItBackUp: boolean;
}

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;

const toDay = (civil: string) => Math.floor(Date.parse(`${civil}T00:00:00Z`) / DAY_MS);

/** Day number of the Monday that starts the week containing `civil`. 1970-01-01 was a Thursday. */
const weekOf = (civil: string) => {
  const d = toDay(civil);
  return d - ((d + 3) % WEEK_DAYS);
};

/**
 * Walks back from the current week. One missed week inside a run is forgiven;
 * a second ends it. Weeks where every calendar day is no_school are skipped
 * (neither hit nor miss), and an unfinished current week is never a miss.
 */
export function weeklyStreak(input: { attended: string[]; schoolDays: StreakDay[]; today: string }): WeeklyStreak {
  const current = weekOf(input.today);
  const hit = new Set(input.attended.map(weekOf).filter((w) => w <= current));
  if (hit.size === 0) return { weeks: 0, pickItBackUp: false };

  const open = new Set<number>();
  const seen = new Set<number>();
  for (const { day, dayType } of input.schoolDays) {
    const w = weekOf(day);
    seen.add(w);
    if (dayType !== "no_school") open.add(w);
  }
  const isBreak = (w: number) => seen.has(w) && !open.has(w);

  const earliest = Math.min(...hit);
  let weeks = 0;
  let misses = 0;
  let pickItBackUp = false;
  let lastFinishedChecked = false;
  for (let w = current; w >= earliest; w -= WEEK_DAYS) {
    if (isBreak(w)) continue;
    if (hit.has(w)) {
      weeks++;
      lastFinishedChecked = true;
      continue;
    }
    if (w === current) continue;
    if (!lastFinishedChecked) {
      pickItBackUp = true;
      lastFinishedChecked = true;
    }
    if (++misses > 1) break;
  }
  // A second miss before any attended week means there is no run to resume.
  return weeks === 0 ? { weeks: 0, pickItBackUp: false } : { weeks, pickItBackUp: pickItBackUp && !hit.has(current) };
}
