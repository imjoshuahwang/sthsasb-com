import { DataRejection } from "../errors";
import { forecastGrade, gradeBandsOf } from "./grade-forecast";
import { gradingPeriodsOf, hoursInPeriod } from "./pace-line";
import { shiftDateBy } from "../../opportunities/schedule";

export type GradeExportRow = {
  "student name": string; email: string; grade_level: number | ""; period: string;
  hours: number; "grade letter": string; "target met": "Y" | "N";
};

export type GradeExportPerson = { email: string; name: string; gradeLevel: number | null; active: boolean };
export type GradeExportEntry = { studentEmail: string; createdAt: string; hours: number; voidedAt?: string | null };

export function gradingExportWindow(settings: { grading_periods?: unknown }, periodName: string) {
  const periods = gradingPeriodsOf(settings);
  const index = periods.findIndex((p) => p.name === periodName);
  if (index < 0) throw new DataRejection(400, "Choose a grading period from Settings.");
  return { period: periods[index], start: index ? shiftDateBy(periods[index - 1].closes_on, 1) : null };
}

export function buildPeriodGrades(input: {
  periodName: string; includeInactive: boolean; now: Date;
  settings: { grading_periods?: unknown; grade_bands?: unknown };
  people: readonly GradeExportPerson[]; entries: readonly GradeExportEntry[];
}): GradeExportRow[] {
  const { period, start } = gradingExportWindow(input.settings, input.periodName);
  const byEmail = new Map<string, GradeExportEntry[]>();
  for (const entry of input.entries) {
    if (entry.voidedAt || Date.parse(entry.createdAt) > input.now.getTime()) continue;
    const list = byEmail.get(entry.studentEmail) ?? [];
    list.push(entry);
    byEmail.set(entry.studentEmail, list);
  }
  const bands = gradeBandsOf(input.settings);
  return input.people.filter((p) => input.includeInactive || p.active).map((p) => {
    const hours = hoursInPeriod(byEmail.get(p.email) ?? [], start, period.closes_on);
    return {
      "student name": p.name, email: p.email, grade_level: p.gradeLevel === null ? "" as const : p.gradeLevel, period: period.name,
      hours, "grade letter": forecastGrade(hours, bands)?.current ?? "", "target met": hours >= period.target_hours ? "Y" as const : "N" as const,
    };
  }).sort((a, b) => a["student name"].localeCompare(b["student name"]) || a.email.localeCompare(b.email));
}
