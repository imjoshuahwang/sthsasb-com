import type { GradeLevel, Opportunity, ResolvedSignup, StudentSummary } from "@/lib/types";
import { GRADE_LEVELS } from "@/lib/types";
import { SCHOOL_TIME_ZONE } from "@/lib/types/schedule";

export type ReportView = "coming" | "attended" | "hours";
export const REPORT_VIEWS: { id: ReportView; label: string }[] = [
  { id: "coming", label: "Who's coming" },
  { id: "attended", label: "Attended" },
  { id: "hours", label: "Hours" },
];

export type ReportFilters = { view: ReportView; eventId?: string; from?: string; to?: string; grade?: GradeLevel };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export function parseFilters(params: Record<string, string | string[] | undefined> | undefined): ReportFilters {
  const p = params ?? {};
  const view = first(p.view);
  const grade = Number(first(p.grade));
  const day = (v: string | undefined) => (v && DAY.test(v) ? v : undefined);
  return {
    view: view === "attended" || view === "hours" ? view : "coming",
    eventId: first(p.eventId),
    from: day(first(p.from)),
    to: day(first(p.to)),
    grade: GRADE_LEVELS.find((g) => g === grade),
  };
}

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: SCHOOL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
/** YYYY-MM-DD of an instant in school time. */
export const schoolDay = (iso: string) => dayFmt.format(new Date(iso));

/** Shifts that can hold signups (not draft/scheduled), in the chosen event and date range. */
export function shiftsInScope(opps: Opportunity[], f: ReportFilters): Opportunity[] {
  return opps.filter((o) => {
    if (o.status === "draft" || o.status === "scheduled") return false;
    if (f.eventId && o.eventId !== f.eventId) return false;
    const day = schoolDay(o.startsAt);
    return (!f.from || day >= f.from) && (!f.to || day <= f.to);
  });
}

type Person = Pick<StudentSummary, "name" | "gradeLevel" | "totalHours">;
export type SignupRow = {
  event: string; shift: string; date: string; name: string; email: string; grade: number | ""; status: string;
  reflection: string; reflectedAt: string;
};

/** Signup rows for the Coming and Attended views. Only people in `people`
 *  (the student roster) appear, so staff never do. */
export function signupRows(opts: {
  view: "coming" | "attended"; shifts: Opportunity[]; signups: ResolvedSignup[];
  eventNames: Map<string, string>; people: Map<string, Person>; grade?: GradeLevel;
}): SignupRow[] {
  const shiftOf = new Map(opts.shifts.map((o) => [o.id, o]));
  const rows: (SignupRow & { at: string })[] = [];
  for (const s of opts.signups) {
    const shift = shiftOf.get(s.opportunityId);
    const person = opts.people.get(s.studentEmail);
    if (!shift || !person || s.state !== "active") continue;
    if (opts.grade && person.gradeLevel !== opts.grade) continue;
    if (opts.view === "attended" && s.attended !== true) continue;
    rows.push({
      event: opts.eventNames.get(shift.eventId) ?? shift.title,
      shift: shift.title,
      date: schoolDay(shift.startsAt),
      name: s.studentName,
      email: s.studentEmail,
      grade: person.gradeLevel ?? "",
      status: opts.view === "attended" ? "Attended" : s.slot === "confirmed" ? "Confirmed" : `Waitlist ${s.position}`,
      reflection: s.reflection?.trim() ?? "",
      reflectedAt: s.reflection?.trim() && s.reflectedAt ? schoolDay(s.reflectedAt) : "",
      at: shift.startsAt,
    });
  }
  return rows
    .sort((a, b) => a.at.localeCompare(b.at) || a.shift.localeCompare(b.shift) || a.name.localeCompare(b.name))
    .map(({ at, ...row }) => (void at, row));
}

export type HoursRow = { name: string; email: string; grade: number | ""; hours: number; goal: number };

/** One row per student, hours straight from the student totals (same source as the leaderboard), with the staff-set goal. */
export function hoursRows(students: StudentSummary[], goal: number, grade?: GradeLevel): HoursRow[] {
  return students
    .filter((s) => !grade || s.gradeLevel === grade)
    .map((s) => ({ name: s.name, email: s.email, grade: s.gradeLevel ?? ("" as const), hours: Math.round(s.totalHours * 100) / 100, goal }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
