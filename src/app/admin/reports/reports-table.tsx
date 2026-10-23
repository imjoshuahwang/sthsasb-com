"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";

export type ReportColumn = { id: string; label: string; numeric?: boolean; wrap?: boolean };

/** One report view: row count and CSV export (same columns as the screen), then the table. */
export function ReportsTable({
  view, columns, rows,
}: { view: string; columns: ReportColumn[]; rows: Record<string, string | number>[] }) {
  const csvRows = rows.map((r) => Object.fromEntries(columns.map((c) => [c.label, r[c.id] ?? ""])));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground tabular-nums">{rows.length} {rows.length === 1 ? "row" : "rows"}</p>
        <ExportCsvButton rows={csvRows} filename={`asb-report-${view}-${todayStamp()}.csv`} />
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              {columns.map((c) => (
                <TableHead key={c.id} className={c.numeric ? "text-right" : undefined}>{c.label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8 text-center text-muted-foreground">
                  Nothing matches.
                </TableCell>
              </TableRow>
            ) : rows.map((r, i) => (
              <TableRow key={i}>
                {columns.map((c) => (
                  <TableCell key={c.id} className={c.numeric ? "text-right tabular-nums" : c.wrap ? "min-w-64 whitespace-normal break-words" : "whitespace-nowrap"}>
                    {r[c.id]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
