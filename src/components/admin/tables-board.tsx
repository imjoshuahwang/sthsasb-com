"use client";

import { useState, useTransition } from "react";
import { CheckIcon, DotIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addTableMemberAction, createTableAction, deleteTableAction,
  removeTableMemberAction, renameTableAction, setLtaStatusAction,
} from "@/app/admin/tables/actions";
import { RotaEditor } from "@/components/admin/rota-editor";
import type { LtaGridRow, RotaRow } from "@/app/admin/tables/grid-model";
import type { AsbTable } from "@/lib/data/api/tables";
import type { TableSummary } from "@/lib/data/core/tables";
import { cn } from "@/lib/utils";

export interface TablesBoardProps {
  tables: AsbTable[];
  summaries: TableSummary[];
  grid: LtaGridRow[];
  weeks: string[];
  currentWeek: string;
  roster: { email: string; name: string }[];
  rotaRows: RotaRow[];
}

const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const dayLabel = (key: string) => dayFmt.format(new Date(`${key}T00:00:00Z`));

export function TablesBoard({ tables, summaries, grid, weeks, currentWeek, roster, rotaRows }: TablesBoardProps) {
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const seated = new Set(tables.flatMap((t) => t.members.map((m) => m.email)));
  const free = roster.filter((s) => !seated.has(s.email));

  function run(task: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    startTransition(async () => {
      const result = await task();
      if (!result.ok) toast.error(result.error ?? "Something went wrong.");
      else after?.();
    });
  }

  return (
    <div className="flex flex-col gap-8">
      <form
        className="flex max-w-sm gap-2"
        onSubmit={(e) => { e.preventDefault(); run(() => createTableAction({ name }), () => setName("")); }}
      >
        <Input aria-label="New table name" placeholder="New table" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={!name.trim()} loading={pending}>Add table</Button>
      </form>

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {tables.map((table) => (
          <article key={table.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-2">
              <Input
                aria-label={`Rename ${table.name}`}
                defaultValue={table.name}
                key={table.name}
                className="font-medium"
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (next && next !== table.name) run(() => renameTableAction({ id: table.id, name: next }));
                  else e.target.value = table.name;
                }}
              />
              <Button
                variant="destructive" size="sm" disabled={pending}
                onClick={() => {
                  if (window.confirm(`Delete ${table.name}? Its members and LTA history go with it.`)) run(() => deleteTableAction({ id: table.id }));
                }}
              >Delete</Button>
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {table.members.map((m) => (
                <li key={m.email} className="flex items-center gap-1 rounded-lg bg-muted py-1 pr-1 pl-2.5 text-sm">
                  {m.name}
                  <button
                    type="button" aria-label={`Remove ${m.name}`} disabled={pending}
                    className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                    onClick={() => run(() => removeTableMemberAction({ tableId: table.id, studentEmail: m.email }))}
                  ><XIcon className="size-3.5" /></button>
                </li>
              ))}
            </ul>
            <select
              aria-label={`Add a student to ${table.name}`}
              value="" disabled={pending || free.length === 0}
              className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm"
              onChange={(e) => e.target.value && run(() => addTableMemberAction({ tableId: table.id, studentEmail: e.target.value }))}
            >
              <option value="">Add student</option>
              {free.map((s) => <option key={s.email} value={s.email}>{s.name}</option>)}
            </select>
          </article>
        ))}
      </section>

      {tables.length > 0 && <RotaEditor tables={tables} rows={rotaRows} currentWeek={currentWeek} />}

      {tables.length > 0 && (
        <section className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-[0.08em] text-muted-foreground">
                <th className="sticky left-0 bg-background px-3 py-2 font-medium">Table</th>
                {weeks.map((w) => (
                  <th key={w} aria-current={w === currentWeek ? "date" : undefined} className={cn("px-2 py-2 text-center font-medium whitespace-nowrap", w === currentWeek && "text-foreground")}>{dayLabel(w)}</th>
                ))}
                <th className="px-3 py-2 font-medium whitespace-nowrap">Last LTA</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">Done</th>
                <th className="px-3 py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {tables.map((table) => {
                const row = grid.find((r) => r.tableId === table.id);
                const sum = summaries.find((s) => s.tableId === table.id);
                return (
                  <tr key={table.id} className="border-b border-border last:border-0">
                    <th scope="row" className="sticky left-0 bg-background px-3 py-2 text-left font-medium whitespace-nowrap">{table.name}</th>
                    {row?.cells.map((cell) => (
                      <td key={cell.weekKey} className="px-1 py-1 text-center">
                        <button
                          type="button" disabled={pending || cell.weekKey > currentWeek}
                          aria-pressed={cell.done}
                          aria-label={`${table.name}, week of ${dayLabel(cell.weekKey)}: ${cell.done ? "done" : "not run"}${cell.planned ? ", scheduled" : ""}`}
                          className={cn(
                            "inline-flex size-8 items-center justify-center rounded-lg border",
                            cell.done ? "border-transparent bg-muted text-forest" : cell.planned ? "border-forest/40 text-forest" : "border-border text-transparent hover:bg-muted",
                          )}
                          onClick={() => run(() => setLtaStatusAction({ tableId: table.id, weekKey: cell.weekKey, done: !cell.done }))}
                        >{cell.planned && !cell.done ? <DotIcon className="size-5" /> : <CheckIcon className="size-4" />}</button>
                      </td>
                    ))}
                    <td className="px-3 py-2 whitespace-nowrap">{sum?.lastLta ? dayLabel(sum.lastLta) : "Never"}</td>
                    <td className="px-3 py-2 tabular-nums">{sum?.doneThisTerm ?? 0}</td>
                    <td className="px-3 py-2">{sum?.overdue ? <Badge variant="warn">Overdue</Badge> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
