// Grading-period deadlines and the pace line (#203). Pure and shared by the
// mock and Supabase backends; validateGradingPeriods is mirrored by
// valid_grading_periods() in migration 0043. paceLine takes plain dates, so
// the advisor at-risk list can call it for a whole roster off one calendar load.

import { DataRejection } from "../errors";
import { schoolDateOf, shiftDateBy } from "../../opportunities/schedule";

export type GradingPeriod = { name: string; closes_on: string; target_hours: number };
export type PaceStatus = "on-track" | "behind";
export type PaceResult = {
  status: PaceStatus;
  text: string;
  /** Hours still needed to reach the target (0 once met). */
  shortBy: number;
  /** Hours per counted school day so far, 2 decimals; null with no hours yet. */
  paceHrsPerDay: number | null;
  /** School date the target is reached at this pace; null when closed, met, or beyond the calendar. */
  finishOn: string | null;
};

export const MAX_GRADING_PERIODS = 8;
export const MAX_PERIOD_NAME = 20;
export const MAX_PERIOD_TARGET = 500;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (v: unknown): v is string => {
  if (typeof v !== "string" || !ISO_DATE.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
};

/** Throws a DataRejection whose message tells staff what to fix. */
export function validateGradingPeriods(value: unknown): asserts value is GradingPeriod[] {
  const bad = (msg: string) => new DataRejection(400, msg);
  if (!Array.isArray(value)) throw bad("Grading periods must be a list.");
  if (value.length > MAX_GRADING_PERIODS) throw bad(`Use at most ${MAX_GRADING_PERIODS} grading periods.`);
  const names = new Set<string>();
  let prev = "";
  for (const [i, p] of value.entries()) {
    const row = `Period ${i + 1}`;
    if (typeof p !== "object" || p === null || Array.isArray(p)) throw bad(`${row} needs a name, a close date and target hours.`);
    const { name, closes_on: closesOn, target_hours: target } = p as Record<string, unknown>;
    if (typeof name !== "string" || name.trim() !== name || name.length < 1 || name.length > MAX_PERIOD_NAME) {
      throw bad(`${row}: the name must be 1 to ${MAX_PERIOD_NAME} characters.`);
    }
    if (!isRealDate(closesOn)) throw bad(`${row}: the close date must be a real date.`);
    if (typeof target !== "number" || !Number.isFinite(target) || target <= 0 || target > MAX_PERIOD_TARGET) {
      throw bad(`${row}: target hours must be a number above 0, up to ${MAX_PERIOD_TARGET}.`);
    }
    if (closesOn <= prev) throw bad(`Periods must run in order: ${row} must close later than the one before it.`);
    if (names.has(name)) throw bad(`Each name can appear only once: ${name} is repeated.`);
    names.add(name);
    prev = closesOn;
  }
}

/** The stored periods, or none when unset or invalid (the pace line then hides). */
export function gradingPeriodsOf(settings: { grading_periods?: unknown }): GradingPeriod[] {
  const v = settings.grading_periods;
  try {
    validateGradingPeriods(v);
    return v;
  } catch {
    return [];
  }
}

/** The period still open on `today` (closing day included), else the last one. `start` is the day after the previous period closed; null for the first. */
export function currentPeriod(periods: readonly GradingPeriod[], today: string): { period: GradingPeriod; start: string | null } | null {
  if (periods.length === 0) return null;
  const found = periods.findIndex((p) => p.closes_on >= today);
  const i = found === -1 ? periods.length - 1 : found;
  return { period: periods[i], start: i > 0 ? shiftDateBy(periods[i - 1].closes_on, 1) : null };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Ledger hours whose attended school date falls in [start, closesOn] (start null: from the beginning). */
export function hoursInPeriod(entries: readonly { createdAt: string; hours: number }[], start: string | null, closesOn: string): number {
  let sum = 0;
  for (const e of entries) {
    const day = schoolDateOf(e.createdAt);
    if ((start === null || day >= start) && day <= closesOn) sum += e.hours;
  }
  return round(sum);
}

/** Ascending dates that count toward pace: calendar rows that are not no_school, on a weekday. */
export function countedSchoolDays(rows: readonly { day: string; dayType: string }[]): string[] {
  return rows
    .filter((r) => r.dayType !== "no_school" && new Date(`${r.day}T12:00:00Z`).getUTCDay() % 6 !== 0)
    .map((r) => r.day)
    .sort();
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const shortDate = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)} ${Number(d.slice(8, 10))}`;
const hrs = (n: number) => `${n} ${n === 1 ? "hr" : "hrs"}`;

/**
 * Where a student stands against a period's target. `schoolDays` is the
 * ascending list of counted school dates (see countedSchoolDays) starting at
 * the period's first day and running past `closesOn`, so a projection can land
 * after the deadline. Pace is hours per counted school day up to `today`;
 * breaks and no_school days are not in the list, so they never dilute it.
 */
export function paceLine(
  hoursInPeriod: number, target: number, closesOn: string, today: string, schoolDays: readonly string[], name = "",
): PaceResult {
  const shortBy = Math.max(0, round(target - hoursInPeriod));
  const label = name || "Period";
  const closes = name ? `${name} closes` : "Closes";
  const result = (status: PaceStatus, text: string, paceHrsPerDay: number | null, finishOn: string | null): PaceResult =>
    ({ status, text, shortBy, paceHrsPerDay, finishOn });

  if (shortBy === 0) return result("on-track", `${label} target met`, null, null);
  if (today > closesOn) return result("behind", `${name ? `${name} closed` : "Closed"} ${shortDate(closesOn)}, ${hrs(shortBy)} short`, null, null);
  if (hoursInPeriod <= 0) return result("behind", "Sign up for a shift to start", null, null);

  const daysSoFar = Math.max(1, schoolDays.filter((d) => d <= today).length);
  const pace = hoursInPeriod / daysSoFar;
  const needed = Math.ceil(shortBy / pace - 1e-9);
  const finishOn = schoolDays.filter((d) => d > today)[needed - 1] ?? null;
  const onTrack = finishOn !== null && finishOn <= closesOn;
  const head = `${closes} ${shortDate(closesOn)}, ${hrs(shortBy)} ${onTrack ? "to go" : "short"}`;
  const tail = finishOn === null
    ? "at your pace you won't finish this year"
    : onTrack
      ? `at your pace you finish ${shortDate(finishOn)}`
      : `at your pace you finish in ${MONTHS[Number(finishOn.slice(5, 7)) - 1]}`;
  return result(onTrack ? "on-track" : "behind", `${head}; ${tail}`, round(pace), finishOn);
}

/**
 * One student's line for the period open on `today`. Pass a roster's entries
 * and one shared calendar read (listSchoolDays through the year's last day).
 * Null when staff have set no periods.
 */
export function paceLineFor(
  periods: readonly GradingPeriod[],
  entries: readonly { createdAt: string; hours: number }[],
  calendar: readonly { day: string; dayType: string }[],
  today: string,
): PaceResult | null {
  const current = currentPeriod(periods, today);
  if (!current) return null;
  const { period, start } = current;
  const days = countedSchoolDays(calendar).filter((d) => start === null || d >= start);
  return paceLine(hoursInPeriod(entries, start, period.closes_on), period.target_hours, period.closes_on, today, days, period.name);
}
