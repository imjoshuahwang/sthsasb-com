import { db } from "@/lib/data";
import { pacificToday } from "@/lib/data/core";
import { weekKeyOf } from "@/lib/data/core/tables";
import { isStudentEmail } from "@/lib/students";
import { PageHeader } from "@/components/shell/page-header";
import { TablesBoard } from "@/components/admin/tables-board";
import { buildLtaGrid, termWeeks } from "./grid-model";

export default async function AdminTablesPage() {
  const today = pacificToday();
  const weeks = termWeeks(today);
  const [tables, summaries, records, students] = await Promise.all([
    db.listTables(),
    db.listTableSummaries(today),
    db.listLtaRecords(weeks[0], weeks[weeks.length - 1]),
    db.listStudents(),
  ]);
  const roster = students.filter((s) => isStudentEmail(s.email)).map(({ email, name }) => ({ email, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Tables" />
      <TablesBoard
        tables={tables} summaries={summaries} weeks={weeks} currentWeek={weekKeyOf(today)}
        grid={buildLtaGrid(tables, records, weeks)} roster={roster}
      />
    </div>
  );
}
