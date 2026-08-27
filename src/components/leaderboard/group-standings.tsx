"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { roundUpHours } from "@/lib/hours";

/**
 * "Class of 2028 has 340 hours" is the number that makes a class competition
 * possible — the per-student leaderboard above answers "how am I doing",
 * this answers "how is my class doing". Same bar-and-number shape, aggregated
 * instead of individual, which is also why it carries no privacy weight: a
 * class or club total names no one.
 */

export interface GroupRow {
  label: string;
  students: number;
  totalHours: number;
}

type Tab = "class" | "club";

export function GroupStandings({ byClass, byClub }: { byClass: GroupRow[]; byClub: GroupRow[] }) {
  const [tab, setTab] = useState<Tab>("class");
  const all = (tab === "class" ? byClass : byClub).filter((r) => r.students > 0);
  // A club nobody's logged hours for yet is real, but 30 rows of "0h" is
  // noise, not signal — say how many are silent instead of listing them.
  const rows = all.filter((r) => r.totalHours > 0);
  const silent = all.length - rows.length;
  const max = Math.max(1, ...rows.map((r) => r.totalHours));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium tracking-tight text-foreground">Standings by group</h2>
        <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
          {(["class", "club"] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                tab === t ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              By {t}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl bg-card px-3.5 py-4 text-center text-sm text-muted-foreground ring-1 ring-border">
          No {tab === "class" ? "class" : "club"} has earned hours yet.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl ring-1 ring-border">
          <ol>
            {rows.slice(0, 15).map((r) => {
              const pct = (r.totalHours / max) * 100;
              const avg = r.students ? roundUpHours(r.totalHours / r.students) : 0;
              return (
                <li key={r.label} className="relative flex items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0">
                  <span aria-hidden className="absolute inset-y-0 left-0 bg-primary/[0.07]" style={{ width: `${pct}%` }} />
                  <span className="relative min-w-0 flex-1 truncate text-sm text-foreground">
                    {r.label}
                    <span className="ml-1.5 text-xs text-muted-foreground">
                      {r.students} student{r.students === 1 ? "" : "s"} · {avg}h avg
                    </span>
                  </span>
                  <span className="relative shrink-0 font-mono text-sm tabular-nums text-foreground">
                    {roundUpHours(r.totalHours)}
                    <span className="text-muted-foreground">h</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {(silent > 0 || rows.length > 15) && (
        <p className="text-xs text-muted-foreground">
          {rows.length > 15 && `${rows.length - 15} more with hours, not shown. `}
          {silent > 0 && `${silent} more ${tab === "class" ? (silent === 1 ? "class" : "classes") : (silent === 1 ? "club" : "clubs")} with no hours logged yet.`}
        </p>
      )}
    </div>
  );
}
