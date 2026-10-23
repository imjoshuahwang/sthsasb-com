import Link from "next/link";
import type { AtRiskStudent } from "@/lib/data/core/at-risk";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { atRiskCsvRows, atRiskRows } from "@/components/admin/at-risk-model";

/** Students projected to miss the open period's target, worst first. The caller renders nothing when the list is empty. */
export function AtRiskPanel({ list, today }: { list: readonly AtRiskStudent[]; today: string }) {
  const rows = atRiskRows(list);
  return (
    <div className="t-content-reveal flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground tabular-nums">{list[0]?.period} · {rows.length} projected short</p>
        <ExportCsvButton rows={atRiskCsvRows(list)} filename={`asb-at-risk-${today}.csv`} />
      </div>
      <ul className="flex flex-col divide-y divide-border">
        {rows.map((r) => (
          <li key={r.email} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
            <div className="min-w-0">
              <Link href={r.href} className="block truncate text-foreground hover:underline">{r.name}</Link>
              <span className="text-xs text-muted-foreground">Last shift {r.lastShift}</span>
            </div>
            <span className="shrink-0 text-right tabular-nums text-muted-foreground">
              {r.hours} / {r.target}h <span className="text-destructive">to {r.projected}h</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
