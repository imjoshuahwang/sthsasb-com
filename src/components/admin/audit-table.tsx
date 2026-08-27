"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Search } from "lucide-react";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { EmptyState } from "@/components/shell/empty-state";
import { todayStamp } from "@/components/admin/csv";
import { ACTION_LABEL, AUDIT_CATEGORIES, type AuditKind } from "@/lib/audit";
import { bestScore } from "@/lib/search";
import { cn } from "@/lib/utils";
import { useSlashFocus } from "@/lib/hooks/use-slash-focus";
import type { AuditEvent } from "@/lib/types";
import { STICKY_HEAD, TableScroller } from "@/components/admin/table-shell";

type Row = AuditEvent & { kind: AuditKind };

/**
 * The audit log, split by kind.
 *
 * As one undifferentiated stream it was technically complete and practically
 * unusable — "who gave that student four hours" and "who changed the capacity
 * on Club Rush" scrolled past each other in the same column. The categories
 * are the questions people actually arrive with; each one carries a line
 * saying what it covers, so picking the right tab doesn't require guessing.
 */
export function AuditTable({ events, initialKind }: { events: Row[]; initialKind: string }) {
  const [kind, setKind] = useState<AuditKind | "all">(
    AUDIT_CATEGORIES.some((c) => c.id === initialKind) ? (initialKind as AuditKind) : "all",
  );
  const [query, setQuery] = useState("");
  const searchRef = useSlashFocus();

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of events) map.set(e.kind, (map.get(e.kind) ?? 0) + 1);
    return map;
  }, [events]);

  const shown = useMemo(
    () =>
      events.filter((e) => {
        if (kind !== "all" && e.kind !== kind) return false;
        if (query.trim() && bestScore([e.detail, e.actor, e.action], query.trim()) < 0.45) return false;
        return true;
      }),
    [events, kind, query],
  );

  const active = AUDIT_CATEGORIES.find((c) => c.id === kind);

  return (
    <div className="flex flex-col gap-3">
      <div className="print-controls flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-0.5 rounded-lg bg-muted p-0.5">
          <button
            type="button"
            aria-pressed={kind === "all"}
            onClick={() => setKind("all")}
            className={cn(
              "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              kind === "all" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            Everything <span className="ml-1 font-mono tabular-nums opacity-60">{events.length}</span>
          </button>
          {AUDIT_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={kind === c.id}
              onClick={() => setKind(c.id)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                kind === c.id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {c.label} <span className="ml-1 font-mono tabular-nums opacity-60">{counts.get(c.id) ?? 0}</span>
            </button>
          ))}
        </div>

        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 ring-1 ring-border focus-within:ring-2 focus-within:ring-foreground/70 sm:max-w-xs">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a name or a change  /"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>

        <ExportCsvButton
          rows={shown.map((e) => ({ time: e.at, kind: e.kind, actor: e.actor, action: e.action, detail: e.detail }))}
          filename={`asb-audit-${kind}-${todayStamp()}.csv`}
        />
      </div>

      {active && <p className="text-xs text-muted-foreground">{active.blurb}</p>}

      {shown.length === 0 ? (
        <EmptyState
          title="Nothing logged here yet."
          hint="Entries appear the moment somebody changes something — this list is written, never edited."
        />
      ) : (
        <TableScroller>
          <table className={cn("w-full min-w-[720px] border-collapse text-sm", STICKY_HEAD)}>
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="w-44 px-3 py-2 text-left font-medium">When</th>
                <th className="w-32 px-3 py-2 text-left font-medium">What</th>
                <th className="w-52 px-3 py-2 text-left font-medium">Who</th>
                <th className="px-3 py-2 text-left font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id} className="border-t border-border">
                  <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">
                    {format(new Date(e.at), "MMM d, yyyy h:mm a")}
                  </td>
                  <td className="px-3 py-2">
                    <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[11px] font-medium text-foreground">
                      {ACTION_LABEL[e.action] ?? e.action}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">{e.actor}</td>
                  <td className="px-3 py-2 text-foreground">{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroller>
      )}
    </div>
  );
}
