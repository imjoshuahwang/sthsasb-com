"use client";

import { useState } from "react";
import { format } from "date-fns";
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
  const monthLabels = weeks.map((week, index) => {
    const firstOfMonth = week.find((day) => new Date(`${day.date}T12:00:00`).getDate() === 1);
    return index === 0 || firstOfMonth ? format(new Date(`${(firstOfMonth ?? week[0]).date}T12:00:00`), "MMM") : "";
  });

  return (
    <div className="rounded-xl bg-card p-4 ring-1 ring-border">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium tracking-tight text-foreground">{title}</h3>
        <p className="h-4 text-xs text-muted-foreground">
          {hover ? `${hover.count} signup${hover.count === 1 ? "" : "s"} · ${format(new Date(`${hover.date}T12:00:00`), "EEE, MMM d")}` : `Busiest day: ${max}`}
        </p>
      </div>

      <div className="mt-3 overflow-x-auto pb-1">
        <div className="flex min-w-max gap-1.5">
          <div className="mt-[17px] flex flex-col gap-[3px] font-mono text-[10px] leading-[11px] text-muted-foreground">
            <span className="h-[11px]" /><span>Mon</span><span className="h-[11px]" /><span>Wed</span><span className="h-[11px]" /><span>Fri</span><span className="h-[11px]" />
          </div>
          <div>
            <div className="grid grid-flow-col auto-cols-[11px] gap-[3px] font-mono text-[10px] leading-[11px] text-muted-foreground">
              {monthLabels.map((label, index) => <span key={`${label}-${index}`} className="h-[11px]">{label}</span>)}
            </div>
            <div className="mt-[3px] flex gap-[3px]">
              {weeks.map((week, wi) => (
                <div key={wi} className="flex flex-col gap-[3px]">
                  {week.map((day) => (
                    <span
                      key={day.date}
                      onMouseEnter={() => setHover(day)}
                      onMouseLeave={() => setHover(null)}
                      title={`${day.count} signup${day.count === 1 ? "" : "s"} · ${format(new Date(`${day.date}T12:00:00`), "EEE, MMM d")}`}
                      className={cn(
                        "size-[11px] shrink-0 rounded-[2px] ring-1 ring-inset ring-foreground/[0.04] transition-transform hover:scale-125",
                        STEPS[stepFor(day.count, max)],
                      )}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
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
