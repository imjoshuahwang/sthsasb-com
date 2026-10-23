// At-risk list (#211): active roster students projected to miss the open
// grading period's target. Pure and shared by the mock and Supabase backends;
// the SQL side (at_risk_period_hours, migration 0047) only sums hours.

import { shiftDateBy } from "../../opportunities/schedule";
import { countedSchoolDays, currentPeriod, gradingPeriodsOf, paceLine, type GradingPeriod } from "./pace-line";

export const DEFAULT_AT_RISK_LEAD_DAYS = 14;
export const MAX_AT_RISK_LEAD_DAYS = 60;

export type AtRiskStudent = {
  email: string;
  name: string;
  /** Hours earned so far in the open period. */
  hours: number;
  target: number;
  /** Hours at close if the student keeps their pace so far. */
  projectedHours: number;
  /** School date of the last earned shift, ever; null if none. */
  lastShiftOn: string | null;
  period: string;
};

/** One active roster student's period sums, as the at_risk_period_hours RPC returns them. */
export type AtRiskRow = { email: string; name: string; periodHours: number; lastShiftOn: string | null };

/** Whole days (1..60) staff set, or the default when unset or invalid. */
export function atRiskLeadDaysOf(settings: { at_risk_lead_days?: unknown }): number {
  const v = settings.at_risk_lead_days;
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_AT_RISK_LEAD_DAYS ? v : DEFAULT_AT_RISK_LEAD_DAYS;
}

export type AtRiskWindow = { period: GradingPeriod; start: string | null };

/** The open period when `today` is within the lead window before it closes (closing day included), else null. */
export function atRiskWindow(settings: { grading_periods?: unknown; at_risk_lead_days?: unknown }, today: string): AtRiskWindow | null {
  const current = currentPeriod(gradingPeriodsOf(settings), today);
  if (!current || today > current.period.closes_on) return null;
  return today >= shiftDateBy(current.period.closes_on, -atRiskLeadDaysOf(settings)) ? current : null;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Students projected short of the target, worst (largest projected shortfall) first. `calendar` must run past the close date. */
export function rankAtRisk(
  window: AtRiskWindow, rows: readonly AtRiskRow[], calendar: readonly { day: string; dayType: string }[], today: string,
): AtRiskStudent[] {
  const { period, start } = window;
  const days = countedSchoolDays(calendar).filter((d) => start === null || d >= start);
  const soFar = Math.max(1, days.filter((d) => d <= today).length);
  const left = days.filter((d) => d > today && d <= period.closes_on).length;
  const out: AtRiskStudent[] = [];
  for (const r of rows) {
    const hours = round(r.periodHours);
    const pace = paceLine(hours, period.target_hours, period.closes_on, today, days, period.name);
    if (pace.status !== "behind" || pace.shortBy === 0) continue;
    out.push({
      email: r.email, name: r.name, hours, target: period.target_hours,
      projectedHours: round(hours > 0 ? hours + (hours / soFar) * left : 0),
      lastShiftOn: r.lastShiftOn, period: period.name,
    });
  }
  return out.sort((a, b) =>
    (b.target - b.projectedHours) - (a.target - a.projectedHours) || a.hours - b.hours || a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
}
