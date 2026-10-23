import { db } from "@/lib/data";
import { pacificToday } from "@/lib/data/core";
import { weekKeyOf } from "@/lib/data/core/tables";
import { weekEnd } from "@/lib/data/core/lta-rota";
import { addDays } from "@/lib/data/core/lta-plan";
import { isStudentEmail } from "@/lib/students";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { TablesBoard } from "@/components/admin/tables-board";
import { buildLtaGrid, buildRotaRows, termWeeks, upcomingWeeks } from "./grid-model";

export default async function AdminTablesPage() {
  const today = pacificToday();
  const upcoming = upcomingWeeks(today);
  const weeks = [...termWeeks(today), ...upcoming];
  const rotaWeeks = [weekKeyOf(today), ...upcoming];
  const lastWeek = weeks[weeks.length - 1];
  const [tables, summaries, records, students, rota, skipDates] = await Promise.all([
    db.listTables(),
    db.listTableSummaries(today),
    db.listLtaRecords(weeks[0], lastWeek),
    db.listStudents(),
    db.listLtaRota(weeks[0], lastWeek),
    db.listLtaSkipDates(rotaWeeks[0], weekEnd(lastWeek)),
  ]);
  const plans = await db.listLtaPlans({ from: addDays(today, -7), to: addDays(today, 28), today });
  const roster = students.filter((s) => isStudentEmail(s.email)).map(({ email, name }) => ({ email, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Tables" />
      <TablesBoard
        tables={tables} summaries={summaries} weeks={weeks} currentWeek={weekKeyOf(today)}
        grid={buildLtaGrid(tables, records, weeks, rota)} roster={roster}
        rotaRows={buildRotaRows(rotaWeeks, rota, new Set(skipDates.map((d) => d.day)))}
      />
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">LTA plans by table</h2>
        {tables.map((table) => {
          const entries = plans.filter((p) => p.tableId === table.id);
          return <article key={table.id} className="rounded-xl border border-border bg-card p-4">
            <h3 className="font-medium">{table.name}</h3>
            {entries.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No scheduled LTA</p> :
              <ul className="mt-2 grid gap-3">
                {entries.map((entry) => <li key={entry.weekStart} className="border-t border-border pt-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    <time dateTime={entry.ltaDate}>{entry.ltaDate}</time>
                    {entry.overdue && <Badge variant="warn">Plan overdue</Badge>}
                    {!entry.plan && !entry.overdue && <Badge variant="outline">No plan</Badge>}
                  </div>
                  {entry.plan && <dl className="mt-2 grid gap-1 sm:grid-cols-2">
                    {([['Activity', entry.plan.activity], ['Speakers', entry.plan.speakers], ['Music', entry.plan.music], ['Lawn games', entry.plan.games], ['Where', entry.plan.space], ['Notes', entry.plan.notes]] as const)
                      .filter(([, value]) => value).map(([label, value]) => <div key={label}><dt className="font-medium">{label}</dt><dd className="whitespace-pre-wrap break-words">{value}</dd></div>)}
                  </dl>}
                  {entry.recap && <div className="mt-2"><p className="font-medium">Recap</p>{entry.recap.map((line, i) => <p key={i}>{line}</p>)}</div>}
                </li>)}
              </ul>}
          </article>;
        })}
      </section>
    </div>
  );
}
