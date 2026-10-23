"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setLtaSkipDateAction, setRotaTableAction, swapRotaTablesAction } from "@/app/admin/tables/actions";
import type { RotaRow } from "@/app/admin/tables/grid-model";
import { cn } from "@/lib/utils";

const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const dayLabel = (key: string) => dayFmt.format(new Date(`${key}T00:00:00Z`));
const selectClass = "h-8 rounded-lg border border-input bg-background px-2 text-sm";

export interface RotaEditorProps {
  tables: { id: string; name: string }[];
  rows: RotaRow[];
  /** Swaps apply from this Monday on, so weeks already run keep their history. */
  currentWeek: string;
}

export function RotaEditor({ tables, rows, currentWeek }: RotaEditorProps) {
  const [pending, startTransition] = useTransition();
  const [swapA, setSwapA] = useState("");
  const [swapB, setSwapB] = useState("");

  function run(task: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    startTransition(async () => {
      const result = await task();
      if (!result.ok) toast.error(result.error ?? "Something went wrong.");
      else after?.();
    });
  }

  return (
    <section aria-labelledby="rota-h" className="flex flex-col gap-3">
      <h2 id="rota-h" className="label text-muted-foreground">Rota</h2>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Swap first table" value={swapA} onChange={(e) => setSwapA(e.target.value)} className={selectClass}>
          <option value="">Table</option>
          {tables.map((t) => <option key={t.id} value={t.id} disabled={t.id === swapB}>{t.name}</option>)}
        </select>
        <select aria-label="Swap second table" value={swapB} onChange={(e) => setSwapB(e.target.value)} className={selectClass}>
          <option value="">Table</option>
          {tables.map((t) => <option key={t.id} value={t.id} disabled={t.id === swapA}>{t.name}</option>)}
        </select>
        <Button
          disabled={!swapA || !swapB} loading={pending}
          onClick={() => run(() => swapRotaTablesAction({ tableA: swapA, tableB: swapB, fromWeek: currentWeek }), () => { setSwapA(""); setSwapB(""); })}
        >Swap</Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <tbody>
            {rows.map((row) => (
              <tr key={row.weekKey} className="border-b border-border last:border-0">
                <th scope="row" className="px-3 py-2 text-left font-medium whitespace-nowrap">{dayLabel(row.weekKey)}</th>
                <td className="px-2 py-1.5">
                  <select
                    aria-label={`Table for week of ${dayLabel(row.weekKey)}`}
                    value={row.tableId ?? ""} disabled={pending} className={cn(selectClass, "w-full min-w-32")}
                    onChange={(e) => run(() => setRotaTableAction({ weekKey: row.weekKey, tableId: e.target.value || null }))}
                  >
                    <option value="">No LTA</option>
                    {tables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </td>
                <td className="px-2 py-1.5">
                  <div className="flex gap-1.5">
                    {row.days.map((d) => (
                      <button
                        key={d.day} type="button" disabled={pending} aria-pressed={d.skipped}
                        aria-label={`${d.skipped ? "Skipped" : "Skip"} ${d.weekday} ${dayLabel(d.day)}`}
                        className={cn(
                          "rounded-lg border px-2 py-1 text-xs whitespace-nowrap",
                          d.skipped ? "border-transparent bg-muted text-muted-foreground line-through" : d.day === row.ltaDate ? "border-forest text-forest" : "border-border text-muted-foreground hover:bg-muted",
                        )}
                        onClick={() => run(() => setLtaSkipDateAction({ day: d.day, skip: !d.skipped }))}
                      >{d.weekday} {dayLabel(d.day)}</button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
