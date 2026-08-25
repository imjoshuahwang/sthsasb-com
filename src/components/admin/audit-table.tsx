"use client";

import { format } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AuditEvent } from "@/lib/types";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";

export function AuditTable({ events }: { events: AuditEvent[] }) {
  const csvRows = events.map((e) => ({
    time: e.at,
    actor: e.actor,
    action: e.action,
    entity: e.entity,
    detail: e.detail,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-medium text-foreground">Audit log</h2>
          <p className="text-sm text-muted-foreground">
            Every manual change, newest first — the accountability trail.
          </p>
        </div>
        <ExportCsvButton rows={csvRows} filename={`asb-audit-${todayStamp()}.csv`} />
      </div>

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="min-w-40">Time</TableHead>
              <TableHead className="min-w-48">Actor</TableHead>
              <TableHead>Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                  No activity yet.
                </TableCell>
              </TableRow>
            )}
            {events.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="text-muted-foreground">
                  {format(new Date(e.at), "MMM d, yyyy h:mm:ss a")}
                </TableCell>
                <TableCell className="text-muted-foreground">{e.actor}</TableCell>
                <TableCell className="whitespace-normal">{e.detail}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
