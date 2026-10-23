import Link from "next/link";
import { db } from "@/lib/data";
import { hoursGoalOf } from "@/lib/data/core/school-calendar";
import { getCachedRoster } from "@/lib/data/admin-cache";
import { isStudentEmail } from "@/lib/students";
import { GRADE_LEVELS } from "@/lib/types";
import { gradingPeriodsOf } from "@/lib/data/core/pace-line";
import { PageHeader } from "@/components/shell/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar } from "@/components/ui/filter-bar";
import { ReportsTable, type ReportColumn } from "./reports-table";
import { REPORT_VIEWS, hoursRows, parseFilters, shiftsInScope, signupRows, type ReportFilters } from "./report-model";

const SELECT_CLASS = "h-8 rounded-lg border border-input bg-transparent px-2 text-sm";

const SIGNUP_COLUMNS: ReportColumn[] = [
  { id: "event", label: "Event" }, { id: "shift", label: "Shift" }, { id: "date", label: "Date" },
  { id: "name", label: "Student" }, { id: "email", label: "Email" }, { id: "grade", label: "Grade" },
  { id: "status", label: "Status" },
];
const REFLECTION_COLUMNS: ReportColumn[] = [
  { id: "reflection", label: "Reflection", wrap: true }, { id: "reflectedAt", label: "Reflected" },
];
const HOURS_COLUMNS: ReportColumn[] = [
  { id: "name", label: "Student" }, { id: "email", label: "Email" }, { id: "grade", label: "Grade" },
  { id: "hours", label: "Hours", numeric: true }, { id: "goal", label: "Goal", numeric: true },
];

function viewHref(f: ReportFilters, view: string) {
  const q = new URLSearchParams({ view });
  for (const k of ["eventId", "from", "to", "grade"] as const) if (f[k]) q.set(k, String(f[k]));
  return `/admin/reports?${q}`;
}

export default async function AdminReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const f = parseFilters(await searchParams);
  const [opps, roster, settings] = await Promise.all([
    db.listOpportunities({ includeHidden: true }), getCachedRoster(), db.getSettings(),
  ]);
  const students = roster.filter((s) => isStudentEmail(s.email));
  const gradingPeriods = gradingPeriodsOf(settings);

  const events = await db.getEventsByIds([...new Set(opps.map((o) => o.eventId))]);
  const eventNames = new Map(events.map((e) => [e.id, e.name]));

  let columns = HOURS_COLUMNS;
  let rows: Record<string, string | number>[];
  if (f.view === "hours") {
    rows = hoursRows(students, hoursGoalOf(settings), f.grade);
  } else {
    const shifts = shiftsInScope(opps, f);
    const signups = shifts.length ? await db.listSignupsForOpportunities(shifts.map((o) => o.id)) : [];
    rows = signupRows({
      view: f.view, shifts, signups, eventNames, grade: f.grade,
      people: new Map(students.map((s) => [s.email, s])),
    });
    // Reflection columns exist only once someone has written one.
    columns = rows.some((r) => r.reflection) ? [...SIGNUP_COLUMNS, ...REFLECTION_COLUMNS] : SIGNUP_COLUMNS;
  }
  const eventOptions = [...events].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Reports" />
      <nav aria-label="Report view" className="flex gap-1">
        {REPORT_VIEWS.map((v) => (
          <Link
            key={v.id}
            href={viewHref(f, v.id)}
            aria-current={f.view === v.id ? "page" : undefined}
            className={buttonVariants({ variant: f.view === v.id ? "default" : "outline", size: "sm" })}
          >
            {v.label}
          </Link>
        ))}
      </nav>
      <form method="get" action="/admin/reports">
        <input type="hidden" name="view" value={f.view} />
        <FilterBar>
          {f.view !== "hours" ? (
            <>
              <select name="eventId" defaultValue={f.eventId ?? ""} aria-label="Event" className={SELECT_CLASS}>
                <option value="">All events</option>
                {eventOptions.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
              <Input type="date" name="from" defaultValue={f.from} aria-label="From" className="w-40" />
              <Input type="date" name="to" defaultValue={f.to} aria-label="To" className="w-40" />
            </>
          ) : null}
          <select name="grade" defaultValue={f.grade ?? ""} aria-label="Grade" className={SELECT_CLASS}>
            <option value="">All grades</option>
            {GRADE_LEVELS.map((g) => <option key={g} value={g}>Grade {g}</option>)}
          </select>
          <Button type="submit" size="sm">Apply</Button>
          <Link href={`/admin/reports?view=${f.view}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>Clear</Link>
        </FilterBar>
      </form>
      {gradingPeriods.length > 0 ? (
        <form method="get" action="/api/admin/grading-export" className="flex flex-wrap items-center gap-2">
          <select name="period" aria-label="Grading period" className={SELECT_CLASS} required>
            {gradingPeriods.map((period) => <option key={period.name} value={period.name}>{period.name}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="includeInactive" value="1" className="size-4 rounded border border-input accent-primary" />
            Include inactive students
          </label>
          <Button type="submit" size="sm">Download grades CSV</Button>
        </form>
      ) : null}
      <ReportsTable view={f.view} columns={columns} rows={rows} />
    </div>
  );
}
