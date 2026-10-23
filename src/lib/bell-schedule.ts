// Bell schedule lookup for the event form. Santa Teresa runs Mon regular,
// Tue/Thu odd, Wed/Fri even; minimum and no-school days come from the
// school_days calendar (#181), passed in as `overrides` so this file stays pure.
//
// BELL_SCHEDULE is the one editable table. The real bell times only exist as
// images, so these are PLACEHOLDERS: edit them here when the real ones are known.
// All times are "HH:MM" school time (America/Los_Angeles), never UTC.

import type { DayType } from "@/lib/data/core/school-calendar";

export type BellDayType = Exclude<DayType, "no_school">;
export interface TimeSpan { start: string; end: string }
export interface Bell {
  /** First bell and dismissal. */
  school: TimeSpan;
  lunch: TimeSpan;
  /** Null when the day has no tutorial. */
  tutorial: TimeSpan | null;
}

const FULL_DAY: Bell = {
  school: { start: "08:30", end: "15:30" },
  lunch: { start: "12:15", end: "12:55" },
  tutorial: { start: "10:05", end: "10:35" },
};

export const BELL_SCHEDULE: Record<BellDayType, Bell> = {
  regular: FULL_DAY,
  odd: FULL_DAY,
  even: FULL_DAY,
  minimum: { school: { start: "08:30", end: "13:00" }, lunch: { start: "11:15", end: "11:45" }, tutorial: null },
};

const WEEKDAY_TYPE: Record<number, DayType> = { 1: "regular", 2: "odd", 3: "even", 4: "odd", 5: "even" };

/** Day type a date has without any calendar row; null on weekends. */
export function patternDayType(date: string): DayType | null {
  return WEEKDAY_TYPE[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? null;
}

/** Calendar rows win over the weekday pattern. Null: weekend, nothing to check. */
export function dayTypeOf(date: string, overrides: Readonly<Record<string, DayType>> = {}): DayType | null {
  return overrides[date] ?? patternDayType(date);
}

export const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export function timeLabel(time: string): string {
  const h = Number(time.slice(0, 2));
  return `${h % 12 || 12}:${time.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`;
}

export type PresetKind = "lunch" | "tutorial";
export const PRESET_LABELS: Record<PresetKind, string> = { lunch: "Lunch", tutorial: "Tutorial" };

/** Start time and length for a preset on a day type; null when that day has none. */
export function presetFor(kind: PresetKind, dayType: DayType | null): { startTime: string; durationMinutes: number } | null {
  const span = BELL_SCHEDULE[dayType && dayType !== "no_school" ? dayType : "regular"][kind];
  return span ? { startTime: span.start, durationMinutes: minutesOf(span.end) - minutesOf(span.start) } : null;
}

/** Inline advice for a shift starting at `startTime` on `date`, or null when fine. Never blocks. */
export function startTimeWarning(date: string, startTime: string, overrides?: Readonly<Record<string, DayType>>): string | null {
  const dayType = dayTypeOf(date, overrides);
  if (!dayType) return null;
  if (dayType === "no_school") return "no school.";
  const { start, end } = BELL_SCHEDULE[dayType].school;
  const at = minutesOf(startTime);
  const name = dayType === "minimum" ? "minimum day" : `${dayType} day`;
  if (at < minutesOf(start)) return `starts before the ${timeLabel(start)} first bell (${name}).`;
  if (at >= minutesOf(end)) return `starts after the ${timeLabel(end)} dismissal (${name}).`;
  return null;
}
