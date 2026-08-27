import { Wide, PageHeader } from "@/components/shell/page-header";
import { RosterTable, type RosterRow } from "@/components/admin/roster-table";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { db } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { roundUpHours } from "@/lib/hours";

/**
 * The roster. This is the screen behind "students with hours" and "students
 * without hours" on the dashboard — those tiles link here with the filter
 * pre-applied rather than opening a dead-end summary.
 */
export default async function AdminStudentsPage(props: PageProps<"/admin/students">) {
  const searchParams = await props.searchParams;
  const initialFilter = typeof searchParams.filter === "string" ? searchParams.filter : "all";
  const initialQuery = typeof searchParams.q === "string" ? searchParams.q : "";

  const [students, opportunities] = await Promise.all([
    db.listStudents(),
    db.listOpportunities({ includeHidden: true }),
  ]);
  const roster = ops.listStudents();

  const hoursByEmail = new Map(students.map((s) => [s.email, s.totalHours]));

  // Last signup + attendance record per student, from every opportunity's roster.
  const lastSignup = new Map<string, string>();
  const signupCount = new Map<string, number>();
  const noShowCount = new Map<string, number>();
  for (const o of opportunities) {
    for (const s of await db.listSignups(o.id)) {
      const prev = lastSignup.get(s.studentEmail);
      if (!prev || s.createdAt > prev) lastSignup.set(s.studentEmail, s.createdAt);
      signupCount.set(s.studentEmail, (signupCount.get(s.studentEmail) ?? 0) + 1);
      if (s.attended === false) noShowCount.set(s.studentEmail, (noShowCount.get(s.studentEmail) ?? 0) + 1);
    }
  }

  const rows: RosterRow[] = roster.map((r) => ({
    email: r.email,
    name: r.name,
    grade: r.grade,
    period: r.period,
    officerRole: r.officerRole,
    officerClass: r.officerClass,
    clubs: r.clubs,
    hours: roundUpHours(hoursByEmail.get(r.email) ?? 0),
    signups: signupCount.get(r.email) ?? 0,
    noShows: noShowCount.get(r.email) ?? 0,
    lastSignupAt: lastSignup.get(r.email) ?? null,
  }));

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Roster"
        subtitle={`${rows.length} students · search the way you'd say it out loud — "seniors in 5th with no hours" works.`}
        actions={
          <ExportCsvButton
            rows={rows.map((r) => ({
              name: r.name, email: r.email, grade: r.grade, period: r.period ?? "",
              officer: r.officerRole ?? "", hours: r.hours, signups: r.signups,
              noShows: r.noShows, lastSignup: r.lastSignupAt ?? "",
            }))}
            filename={`asb-roster-${todayStamp()}.csv`}
          />
        }
      />
      <RosterTable rows={rows} initialFilter={initialFilter} initialQuery={initialQuery} />
    </Wide>
  );
}
