"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { STICKY_HEAD, TableScroller } from "@/components/admin/table-shell";

interface Entry { id: string; what: string; when: string; hours: number; source: string }
interface SemesterBlock { id: string; label: string; total: number; entries: Entry[] }

const SOURCE_LABEL: Record<string, string> = {
  attendance: "Confirmed at the shift",
  admin_manual: "Adjusted by an adult",
  gatsby: "Logged through Gatsby",
};

/**
 * Hours history, scoped by semester rather than one undifferentiated list —
 * the number that matters is always "this semester", and an all-time list
 * buries it. Tabs, not a dropdown: there are two semesters, and a dropdown to
 * choose between two things is a click for nothing.
 */
export function HoursHistory({ semesters }: { semesters: SemesterBlock[] }) {
  const [active, setActive] = useState(semesters[semesters.length - 1]?.id ?? "");
  const block = semesters.find((s) => s.id === active) ?? semesters[0];

  if (!block) return null;

  return (
    <div className="flex flex-col gap-2">
      {semesters.length > 1 && (
        <div className="flex items-center gap-0.5 self-start rounded-lg bg-muted p-0.5">
          {semesters.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === active}
              onClick={() => setActive(s.id)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                s.id === active ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s.label} · {s.total}h
            </button>
          ))}
        </div>
      )}

      {block.entries.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          No hours logged in {block.label} yet.
        </p>
      ) : (
        <TableScroller>
          <table className={cn("w-full min-w-[540px] border-collapse text-sm", STICKY_HEAD)}>
            <thead><tr className="text-xs text-muted-foreground"><th className="px-3 py-2 text-right font-medium">Hours</th><th className="px-3 py-2 text-left font-medium">Activity</th><th className="px-3 py-2 text-left font-medium">How it was added</th><th className="px-3 py-2 text-left font-medium">Date</th></tr></thead>
            <tbody>{block.entries.map((e) => (
              <tr key={e.id} className="border-t border-border transition-colors hover:bg-muted/40"><td className={cn("px-3 py-2 text-right font-mono tabular-nums", e.hours < 0 ? "text-destructive" : "text-foreground")}>{e.hours > 0 ? "+" : ""}{e.hours}h</td><td className="px-3 py-2 text-foreground">{e.what}</td><td className="px-3 py-2 text-muted-foreground">{SOURCE_LABEL[e.source] ?? e.source}</td><td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">{e.when}</td></tr>
            ))}</tbody>
          </table>
        </TableScroller>
      )}
    </div>
  );
}
