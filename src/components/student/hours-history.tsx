"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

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
        <div className="overflow-hidden rounded-xl ring-1 ring-border">
          {block.entries.map((e) => (
            <div key={e.id} className="flex items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0">
              <span
                className={cn(
                  "w-10 shrink-0 text-right font-mono text-sm tabular-nums",
                  e.hours < 0 ? "text-destructive" : "text-foreground",
                )}
              >
                {e.hours > 0 ? "+" : ""}
                {e.hours}h
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-foreground">{e.what}</p>
                <p className="truncate text-xs text-muted-foreground">{SOURCE_LABEL[e.source] ?? e.source}</p>
              </div>
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{e.when}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
