// The one source of the Santa Teresa 2026-27 calendar seed. The mock store
// reads buildSchoolDaySeed() directly; migration 0035 carries the same rows as
// a generated block (schoolDaySeedValuesSql) and a test keeps the two equal.
// Days are local calendar dates ("YYYY-MM-DD"), never UTC instants.
//
// Source: st-calendar.md sections 3-5 (district PDF + ST calendar). 180
// instructional days, Aug 6 2026 - Jun 3 2027. Finals days are typed minimum
// as a placeholder: no finals bell schedule is published.

import type { DayType } from "./school-calendar";

export const SEED_SCHOOL_YEAR = "2026-27";
export const SEED_FIRST_DAY = "2026-08-06";
export const SEED_LAST_DAY = "2027-06-03";

export interface SchoolDaySeedRow {
  day: string;
  schoolYear: string;
  dayType: DayType;
  note: string | null;
  source: "seed";
}

/** Weekday pattern: Mon regular (all periods), Tue/Thu odd, Wed/Fri even. */
const WEEKDAY_TYPE: Record<number, DayType> = { 1: "regular", 2: "odd", 3: "even", 4: "odd", 5: "even" };

/** Dates that break the pattern: [day, day_type, note]. */
const EXCEPTIONS: readonly (readonly [string, DayType, string])[] = [
  ["2026-08-06", "regular", "FIRST DAY. ST calendar: All Classes (1-7) first week; bell times for this day NOT confirmed"],
  ["2026-08-07", "regular", "All Classes (1-7) first week; bell times NOT confirmed"],
  ["2026-08-12", "regular", "Welcome Rally in gym at lunch; rally bell times NOT confirmed"],
  ["2026-09-07", "no_school", "Labor Day"],
  ["2026-09-08", "odd", "Labor Day week alternates odd/even (ST calendar)"],
  ["2026-09-09", "even", "Labor Day week alternates odd/even (ST calendar)"],
  ["2026-09-10", "odd", "Labor Day week alternates odd/even (ST calendar)"],
  ["2026-09-11", "even", "Labor Day week alternates odd/even (ST calendar); end of grading period 1"],
  ["2026-09-28", "no_school", "Fall Break"],
  ["2026-09-29", "no_school", "Fall Break"],
  ["2026-09-30", "no_school", "Fall Break"],
  ["2026-10-01", "no_school", "Fall Break"],
  ["2026-10-02", "no_school", "Fall Break"],
  ["2026-10-09", "regular", "HoCo Rally ('Rally Schedule' per ST calendar); rally bell times NOT confirmed"],
  ["2026-10-30", "regular", "End of grading period 2 (Fri; would be even day; confirmed only as grading-period end)"],
  ["2026-11-09", "odd", "Veterans Day week alternates odd/even (ST calendar); Monday is NOT all-periods this week"],
  ["2026-11-10", "even", "Veterans Day week alternates odd/even (ST calendar); Monday is NOT all-periods this week"],
  ["2026-11-11", "no_school", "Veterans Day"],
  ["2026-11-12", "odd", "Veterans Day week alternates odd/even (ST calendar); Monday is NOT all-periods this week"],
  ["2026-11-13", "even", "Veterans Day week alternates odd/even (ST calendar); Monday is NOT all-periods this week"],
  ["2026-11-23", "no_school", "Thanksgiving Break"],
  ["2026-11-24", "no_school", "Thanksgiving Break"],
  ["2026-11-25", "no_school", "Thanksgiving Break"],
  ["2026-11-26", "no_school", "Thanksgiving Break"],
  ["2026-11-27", "no_school", "Thanksgiving Break"],
  ["2026-12-14", "odd", "Semester finals week (ST calendar label)"],
  ["2026-12-15", "even", "Semester 1 finals week (ST calendar label)"],
  ["2026-12-16", "minimum", "S1 finals periods 1,2,7 (finals-day bell times NOT confirmed; day_type minimum is INFERRED)"],
  ["2026-12-17", "minimum", "S1 finals periods 3,5 (bell times NOT confirmed)"],
  ["2026-12-18", "minimum", "S1 finals periods 4,6; last day of semester 1 / grading period 3 (bell times NOT confirmed)"],
  ["2026-12-21", "no_school", "Holiday Break"],
  ["2026-12-22", "no_school", "Holiday Break"],
  ["2026-12-23", "no_school", "Holiday Break"],
  ["2026-12-24", "no_school", "Holiday Break"],
  ["2026-12-25", "no_school", "Holiday Break"],
  ["2026-12-28", "no_school", "Holiday Break"],
  ["2026-12-29", "no_school", "Holiday Break"],
  ["2026-12-30", "no_school", "Holiday Break"],
  ["2026-12-31", "no_school", "Holiday Break"],
  ["2027-01-01", "no_school", "Holiday Break"],
  ["2027-01-18", "no_school", "MLK Day"],
  ["2027-01-19", "odd", "MLK week alternates odd/even (ST calendar)"],
  ["2027-01-20", "even", "MLK week alternates odd/even (ST calendar)"],
  ["2027-01-21", "odd", "MLK week alternates odd/even (ST calendar)"],
  ["2027-01-22", "even", "MLK week alternates odd/even (ST calendar)"],
  ["2027-02-12", "regular", "End of grading period 4"],
  ["2027-02-15", "no_school", "Winter Break"],
  ["2027-02-16", "no_school", "Winter Break"],
  ["2027-02-17", "no_school", "Winter Break"],
  ["2027-02-18", "no_school", "Winter Break"],
  ["2027-02-19", "no_school", "Winter Break"],
  ["2027-03-29", "no_school", "Cesar Chavez Day (observed) (ST calendar calls it Farm Workers Day)"],
  ["2027-03-30", "odd", "Cesar Chavez week alternates odd/even (ST calendar)"],
  ["2027-03-31", "even", "Cesar Chavez week alternates odd/even (ST calendar)"],
  ["2027-04-01", "odd", "Cesar Chavez week alternates odd/even (ST calendar)"],
  ["2027-04-02", "even", "Cesar Chavez week alternates odd/even (ST calendar); end of grading period 5"],
  ["2027-04-05", "no_school", "Spring Break"],
  ["2027-04-06", "no_school", "Spring Break"],
  ["2027-04-07", "no_school", "Spring Break"],
  ["2027-04-08", "no_school", "Spring Break"],
  ["2027-04-09", "no_school", "Spring Break"],
  ["2027-04-12", "regular", "CAASPP testing week begins (ST calendar, week of Apr 12); testing bell schedule NOT confirmed"],
  ["2027-04-30", "no_school", "Mental Health Awareness Day"],
  ["2027-05-03", "regular", "AP testing week 1 (May 3-7); regular bell schedule presumed"],
  ["2027-05-10", "regular", "AP testing week 2 (May 10-14); regular bell schedule presumed"],
  ["2027-05-31", "no_school", "Memorial Day"],
  ["2027-06-01", "minimum", "S2 finals periods 1,2,7 (bell times NOT confirmed; minimum INFERRED)"],
  ["2027-06-02", "minimum", "S2 finals periods 3,5 (bell times NOT confirmed)"],
  ["2027-06-03", "minimum", "LAST DAY. S2 finals periods 4,6; end of grading period 6; STHS graduation that evening (bell times NOT confirmed)"],
];

export const SEED_GRADE_BANDS = [
  { min_hours: 5, letter: "D" },
  { min_hours: 10, letter: "C" },
  { min_hours: 15, letter: "B" },
  { min_hours: 20, letter: "A" },
];

export const SEED_GRADING_PERIODS = [
  { name: "S1", closes_on: "2026-12-18", target_hours: 12 },
  { name: "S2", closes_on: "2027-06-03", target_hours: 13 },
];

export const SEED_SETTINGS = {
  school_year: SEED_SCHOOL_YEAR, hours_goal: 25, grade_bands: SEED_GRADE_BANDS, grading_periods: SEED_GRADING_PERIODS,
} as const;

/** Every weekday SEED_FIRST_DAY..SEED_LAST_DAY, pattern first, exceptions on top. */
export function buildSchoolDaySeed(): SchoolDaySeedRow[] {
  const exceptions = new Map(EXCEPTIONS.map(([day, dayType, note]) => [day, { dayType, note }]));
  const rows: SchoolDaySeedRow[] = [];
  // Walk UTC midnights of the calendar dates: pure date arithmetic, no clock.
  for (let t = Date.parse(`${SEED_FIRST_DAY}T00:00:00Z`); t <= Date.parse(`${SEED_LAST_DAY}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const day = d.toISOString().slice(0, 10);
    const ex = exceptions.get(day);
    rows.push({ day, schoolYear: SEED_SCHOOL_YEAR, dayType: ex?.dayType ?? WEEKDAY_TYPE[dow], note: ex?.note ?? null, source: "seed" });
  }
  return rows;
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** The `values` rows for migration 0035's school_days seed, one per line. */
export function schoolDaySeedValuesSql(): string {
  const rows = buildSchoolDaySeed();
  return rows
    .map((r, i) => `  (${q(r.day)}, ${q(r.schoolYear)}, ${q(r.dayType)}, ${r.note === null ? "null" : q(r.note)}, 'seed')${i === rows.length - 1 ? "" : ","}`)
    .join("\n");
}
