import { TableLtaRing } from "@/app/(site)/leaderboard/table-standings";
import type { TableStanding } from "@/lib/data/core/table-standings";
import { Badge } from "@/components/ui/badge";
import type { MyTable } from "@/lib/data/api/tables";
import { db } from "@/lib/data";
import { myTableView, nextLtaLabel } from "./my-table-model";

/** "My table" and "This week's LTA" cards. Renders nothing when the student has no table. */
export function MyTableCards({ table, nextLta = null, standing = null }: { table: MyTable | null; nextLta?: { date: string } | null; standing?: TableStanding | null }) {
  const view = myTableView(table);
  if (!view) return null;
  const next = nextLtaLabel(nextLta);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <section aria-labelledby="my-table-h" className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-4">
        <h2 id="my-table-h" className="label text-muted-foreground">My table</h2>
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-lg text-foreground">{view.name}</p>
            <p className="text-sm break-words text-muted-foreground">{view.members}</p>
          </div>
          {standing ? <TableLtaRing row={standing} /> : null}
        </div>
        {next ? <p className="text-sm text-foreground">Next LTA {next}</p> : null}
      </section>
      <section aria-labelledby="my-lta-h" className="flex flex-col items-start gap-1.5 rounded-xl border border-border bg-card p-4">
        <h2 id="my-lta-h" className="label text-muted-foreground">This week&apos;s LTA</h2>
        <Badge variant={view.ltaDone ? "success" : "warn"}>{view.ltaLabel}</Badge>
      </section>
    </div>
  );
}

/** Server component for the home page: shows only the signed-in student's table. */
export async function MyTableSection({ email }: { email: string }) {
  const [table, nextLta] = await Promise.all([db.getMyTable(email), db.getNextLtaForMember(email)]);
  if (!table) return null;
  const standings = await db.getTableStandings();
  const standing = standings.rows.find((row) => row.tableId === table.id) ?? null;
  return <MyTableCards table={table} nextLta={nextLta} standing={standing} />;
}
