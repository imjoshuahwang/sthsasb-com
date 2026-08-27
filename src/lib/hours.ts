// One place that decides how an hours number is turned into something a human
// reads. Mr. Pham's rule, stated on 2026-08-26: hours always round UP to the
// next whole hour — a student who worked 90 minutes is credited 2 hours, never
// 1.5. Partial-hour values still exist inside an Opportunity (`hoursValue` can
// be 1.5) because that's what the shift is worth on paper; the rounding is
// applied the moment the hours are *awarded* and again anywhere a total is
// displayed, so the two can never disagree.

/** Round a raw hours number up to the next whole hour. Negative adjustments round away from zero so a -1.5h correction stays a -2h correction. */
export function roundUpHours(hours: number): number {
  if (!Number.isFinite(hours)) return 0;
  return hours < 0 ? -Math.ceil(Math.abs(hours)) : Math.ceil(hours);
}

/** "4h" — the only way an hours number is ever printed. */
export function formatHours(hours: number): string {
  return `${roundUpHours(hours)}h`;
}

/** Signed form for adjustments: "+2h" / "-1h". */
export function formatHoursDelta(hours: number): string {
  const rounded = roundUpHours(hours);
  return `${rounded >= 0 ? "+" : ""}${rounded}h`;
}

// ---------------------------------------------------------------------------
// Semesters
// ---------------------------------------------------------------------------

export interface Semester {
  id: string;
  label: string; // "Fall 2026"
  startsAt: string; // ISO, inclusive
  endsAt: string; // ISO, exclusive
  hoursGoal: number;
}

// ESUHSD calendar shape: fall runs first day of school -> winter break, spring
// runs January -> last day of school. Dates are deliberately generous at the
// edges so a shift on the first or last day still lands in the right term.
export const SEMESTERS: Semester[] = [
  { id: "s26f", label: "Fall 2026", startsAt: "2026-08-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z", hoursGoal: 25 },
  { id: "s27s", label: "Spring 2027", startsAt: "2027-01-01T00:00:00Z", endsAt: "2027-07-01T00:00:00Z", hoursGoal: 25 },
];

export function semesterFor(iso: string): Semester | null {
  const t = new Date(iso).getTime();
  return SEMESTERS.find((s) => t >= new Date(s.startsAt).getTime() && t < new Date(s.endsAt).getTime()) ?? null;
}

/** The semester a given moment falls in, falling back to the last one on the calendar. */
export function currentSemester(nowIso: string): Semester {
  return semesterFor(nowIso) ?? SEMESTERS[SEMESTERS.length - 1];
}

/** Percent of the semester goal reached, clamped to 0-100 and rounded to a whole number. */
export function goalPercent(total: number, goal: number): number {
  if (goal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((roundUpHours(total) / goal) * 100)));
}

/**
 * The calendar year a school year ends in — July onward counts toward next
 * year's end (Fall 2026 ends in "school year 2027"), January-June is already
 * in it. Independent of the SEMESTERS table so it keeps working after this
 * year's two entries age out.
 */
export function schoolYearEndYear(nowIso: string): number {
  const d = new Date(nowIso);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  return month >= 7 ? year + 1 : year;
}

/** A student's graduating class year from their grade — matches the seed data's officerClass convention (grade 12 in the 2026-27 school year is the class of 2027). */
export function classYearForGrade(grade: number, nowIso: string): number {
  return schoolYearEndYear(nowIso) + (12 - grade);
}
