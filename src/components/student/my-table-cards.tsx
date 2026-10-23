import { Badge } from "@/components/ui/badge";
import type { MyTable } from "@/lib/data/api/tables";
import { db } from "@/lib/data";
import { myTableView } from "./my-table-model";

/** "My table" and "This week's LTA" cards. Renders nothing when the student has no table. */
export function MyTableCards({ table }: { table: MyTable | null }) {
  const view = myTableView(table);
  if (!view) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <section aria-labelledby="my-table-h" className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-4">
        <h2 id="my-table-h" className="label text-muted-foreground">My table</h2>
        <p className="text-lg text-foreground">{view.name}</p>
        <p className="text-sm break-words text-muted-foreground">{view.members}</p>
      </section>
      <section aria-labelledby="my-lta-h" className="flex flex-col items-start gap-1.5 rounded-xl border border-border bg-card p-4">
        <h2 id="my-lta-h" className="label text-muted-foreground">This week&apos;s LTA</h2>
        <Badge variant={view.ltaDone ? "success" : "warn"}>{view.ltaLabel}</Badge>
      </section>
    </div>
  );
}

/** Server component for the home page: reads the signed-in student's own table only. */
export async function MyTableSection({ email }: { email: string }) {
  return <MyTableCards table={await db.getMyTable(email)} />;
}
