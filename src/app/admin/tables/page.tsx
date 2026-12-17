import { db } from "@/lib/data";
import { pacificToday } from "@/lib/data/core";
import { weekKeyOf } from "@/lib/data/core/tables";
import { weekEnd } from "@/lib/data/core/lta-rota";
import { isStudentEmail } from "@/lib/students";
import { PageHeader } from "@/components/shell/page-header";
import { TableLeaderboardToggle } from "./table-leaderboard-toggle";
import { TablesBoard } from "@/components/admin/tables-board";
import { buildLtaGrid, buildRotaRows, termWeeks, upcomingWeeks } from "./grid-model";

export default async function AdminTablesPage() {
  const today = pacificToday();
  const upcoming = upcomingWeeks(today);
  const weeks = [...termWeeks(today), ...upcoming];
  const rotaWeeks = [weekKeyOf(today), ...upcoming];
  const lastWeek = weeks[weeks.length - 1];
  const [tables, summaries, records, students, rota, skipDates, leaderboardVisible] = await Promise.all([
    db.listTables(),
    db.listTableSummaries(today),
    db.listLtaRecords(weeks[0], lastWeek),
    db.listStudents(),
    db.listLtaRota(weeks[0], lastWeek),
    db.listLtaSkipDates(rotaWeeks[0], weekEnd(lastWeek)),
    db.getTableLeaderboardVisible(),
  ]);
  const roster = students.filter((s) => isStudentEmail(s.email)).map(({ email, name }) => ({ email, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Tables" />
      <TableLeaderboardToggle visible={leaderboardVisible} />
      <TablesBoard
        tables={tables} summaries={summaries} weeks={weeks} currentWeek={weekKeyOf(today)}
        grid={buildLtaGrid(tables, records, weeks, rota)} roster={roster}
        rotaRows={buildRotaRows(rotaWeeks, rota, new Set(skipDates.map((d) => d.day)))}
      />
    </div>
  );
}
