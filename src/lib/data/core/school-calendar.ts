// Pure rules for the school calendar and app settings. Shared by the mock and
// Supabase backends and mirrored by the CHECKs in migration 0035, so a value
// one side accepts the other accepts too.

import { DataRejection } from "../errors";
import { validateGradeBands } from "./grade-forecast";
import { validateGradingPeriods } from "./pace-line";

export const DAY_TYPES = ["regular", "odd", "even", "minimum", "no_school"] as const;
export type DayType = (typeof DAY_TYPES)[number];

export const SETTING_KEYS = ["hours_goal", "school_year", "advisor_label", "bell_times", "student_email_domain", "grade_bands", "grading_periods", "at_risk_lead_days", "table_leaderboard_visible"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export const MAX_DAY_NOTE = 200;

export const DEFAULT_HOURS_GOAL = 25;

/** The semester hours goal staff set, or the default when unset or invalid. */
export function hoursGoalOf(settings: { hours_goal?: unknown }): number {
  const v = settings.hours_goal;
  return typeof v === "number" && Number.isFinite(v) && v >= 1 && v <= 500 ? v : DEFAULT_HOURS_GOAL;
}

export const isDayType = (v: unknown): v is DayType => typeof v === "string" && (DAY_TYPES as readonly string[]).includes(v);
export const isSettingKey = (v: unknown): v is SettingKey => typeof v === "string" && (SETTING_KEYS as readonly string[]).includes(v);

/** "2026-27" for any local calendar date: the school year rolls over on July 1. */
export function schoolYearOfDate(day: string): string {
  const y = Number(day.slice(0, 4));
  const start = Number(day.slice(5, 7)) >= 7 ? y : y - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

export function validateSchoolDayInput(day: string, dayType: unknown, note: string | null | undefined): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) throw new DataRejection(400, "Day must be a YYYY-MM-DD date.");
  if (!isDayType(dayType)) throw new DataRejection(400, `Day type must be one of: ${DAY_TYPES.join(", ")}.`);
  if (note != null && note.length > MAX_DAY_NOTE) throw new DataRejection(400, `Note must be ${MAX_DAY_NOTE} characters or fewer.`);
}

/** Same per-key rules as the app_settings CHECK constraints. */
export function validateSetting(key: unknown, value: unknown): void {
  if (!isSettingKey(key)) throw new DataRejection(400, `Unknown setting: ${String(key)}.`);
  if (key === "grade_bands") return validateGradeBands(value);
  if (key === "grading_periods") return validateGradingPeriods(value);
  const ok =
    key === "hours_goal" ? typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 500
    : key === "at_risk_lead_days" ? typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 60
    : key === "table_leaderboard_visible" ? typeof value === "boolean"
    : key === "school_year" ? typeof value === "string" && /^\d{4}-\d{2}$/.test(value)
    : key === "bell_times" ? typeof value === "object" && value !== null && !Array.isArray(value)
    : typeof value === "string";
  if (!ok) throw new DataRejection(400, `Invalid value for setting ${key}.`);
}
