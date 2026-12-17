import type { TableStanding } from "@/lib/data/core/table-standings";

/** The accessible count is the source of truth; the SVG is only its visual cue. */
export function TableLtaRing({ row, compact = false }: { row: TableStanding; compact?: boolean }) {
  const progress = Math.max(0, Math.min(1, row.fraction));
  return (
    <div className={`relative flex shrink-0 items-center justify-center ${compact ? "size-14" : "size-20"}`} role="img" aria-label={`${row.done} of ${row.dueSoFar} LTAs completed this term`}>
      <svg viewBox="0 0 80 80" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
        <circle cx="40" cy="40" r="34" fill="none" stroke="currentColor" strokeWidth="7" className="text-muted" />
        <circle cx="40" cy="40" r="34" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${progress * 213.63} 213.63`} className="text-primary" />
      </svg>
      <span className="text-sm font-medium tabular-nums text-foreground">{row.done} / {row.dueSoFar}</span>
    </div>
  );
}

export function TableStandingsPanel({ rows, visible }: { rows: TableStanding[]; visible: boolean }) {
  if (!visible || rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="tables-board-heading">
      <h2 id="tables-board-heading" className="label text-muted-foreground">Tables</h2>
      <ol className="divide-y divide-border rounded-xl border border-border bg-card px-4">
        {rows.map((row) => (
          <li key={row.tableId} className="flex items-center gap-3 py-3">
            <span className="w-7 shrink-0 text-sm tabular-nums text-muted-foreground">#{row.rank}</span>
            <span className="min-w-0 flex-1 text-sm text-foreground">{row.name}</span>
            {row.keepGoing ? <span className="text-xs text-muted-foreground">Keep going</span> : null}
            <TableLtaRing row={row} compact />
          </li>
        ))}
      </ol>
    </section>
  );
}
