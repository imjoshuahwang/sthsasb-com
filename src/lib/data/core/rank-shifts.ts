import { assertEligible, findOverlap, type ShiftWindow } from "./signups";

export type RankableShift = ShiftWindow & {
  status: string;
  publishAt?: string | null;
  archivedAt?: string | null;
  eligibleGrades?: number[] | null;
  spotsLeft: number;
  hoursValue: number;
  bonusHours: number;
};

/** The same student-facing gates as signup_atomic, followed by useful hours. */
export function rankShifts<T extends RankableShift>(
  student: { gradeLevel: number | null }, openShifts: readonly T[], signups: readonly ShiftWindow[], gap: number,
  now: number | Date,
): T[] {
  if (gap <= 0) return [];
  const time = Number(now);
  const eligible = openShifts.filter((shift) => {
    if (shift.status !== "open" || shift.archivedAt || shift.spotsLeft <= 0) return false;
    if (Date.parse(shift.startsAt) <= time || (shift.publishAt && Date.parse(shift.publishAt) > time)) return false;
    if (signups.some((signup) => signup.id === shift.id) || findOverlap(shift, [...signups])) return false;
    try { assertEligible(student.gradeLevel, shift.eligibleGrades); } catch { return false; }
    return true;
  });
  return eligible.sort((a, b) =>
    Math.min(b.hoursValue + b.bonusHours, gap) - Math.min(a.hoursValue + a.bonusHours, gap)
    || a.startsAt.localeCompare(b.startsAt) || a.id!.localeCompare(b.id!)).slice(0, 3);
}
