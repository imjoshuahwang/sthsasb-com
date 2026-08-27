"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export interface HeatDay { date: string; count: number; label: string }

/**
 * Signup activity, one cell per day.
 *
 * The data's job here is magnitude over time at a glance — "which weeks were
 * dead" — so it gets a sequential ramp: ONE hue, light to dark, with an
 * explicitly neutral step for zero so "nothing happened" never reads as "a
 * little happened". No rainbow, no second hue. The legend is always present
 * and every cell carries its own tooltip, so nothing depends on reading the
 * colour precisely.
 */
const STEPS = [
  "bg-muted",                 // 0 — neutral, deliberately not part of the ramp
  "bg-primary/15",
  "bg-primary/35",
  "bg-primary/60",
  "bg-primary/85",
];

function stepFor(count: number, max: number): number {
  if (count <= 0) return 0;
  if (max <= 1) return 4;
  const ratio = count / max;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

export function ActivityHeatmap({ days, title }: { days: HeatDay[]; title: string }) {
  const [hover, setHover] = useState<HeatDay | null>(null);
  const max = days.reduce((m, d) => Math.max(m, d.count), 0);

  // Columns of 7, Sunday at the top — the shape everyone already knows.
  const weeks: HeatDay[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));

  return (
    <div className="rounded-xl bg-card p-4 ring-1 ring-border">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium tracking-tight text-foreground">{title}</h3>
        <p className="h-4 text-xs text-muted-foreground">
          {hover ? `${hover.label} — ${hover.count} signup${hover.count === 1 ? "" : "s"}` : `Busiest day: ${max}`}
        </p>
      </div>

      <div className="mt-3 flex gap-[3px] overflow-x-auto pb-1">
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-col gap-[3px]">
            {week.map((day) => (
              <span
                key={day.date}
                onMouseEnter={() => setHover(day)}
                onMouseLeave={() => setHover(null)}
                title={`${day.label} — ${day.count} signup${day.count === 1 ? "" : "s"}`}
                className={cn(
                  "size-[11px] shrink-0 rounded-[2px] ring-1 ring-inset ring-foreground/[0.04] transition-transform hover:scale-125",
                  STEPS[stepFor(day.count, max)],
                )}
              />
            ))}
          </div>
        ))}
      </div>

      <div className="mt-2 flex items-center gap-1.5 text-[10px] text-muted-foreground">
        <span>Quiet</span>
        {STEPS.map((s) => (
          <span key={s} className={cn("size-[11px] rounded-[2px] ring-1 ring-inset ring-foreground/[0.04]", s)} />
        ))}
        <span>Busy</span>
      </div>
    </div>
  );
}
