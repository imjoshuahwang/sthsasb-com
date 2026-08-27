"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay,
  isSameMonth, startOfMonth, startOfWeek, subMonths,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CalendarEntry {
  id: string;
  date: string; // yyyy-MM-dd
  kind: "shift" | "task" | "meeting";
  title: string;
  detail: string;
  color: string;
  href: string;
  muted: boolean;
}

const KIND_LABEL: Record<CalendarEntry["kind"], string> = {
  shift: "Shift",
  task: "Task",
  meeting: "Meeting",
};

export function MonthCalendar({ entries, initialMonth }: { entries: CalendarEntry[]; initialMonth: string | null }) {
  const [cursor, setCursor] = useState(() => {
    const parsed = initialMonth ? new Date(`${initialMonth}-01T12:00:00`) : new Date();
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [kinds, setKinds] = useState<Set<CalendarEntry["kind"]>>(new Set(["shift", "task", "meeting"]));

  const days = useMemo(() => {
    const from = startOfWeek(startOfMonth(cursor));
    const to = endOfWeek(endOfMonth(cursor));
    return eachDayOfInterval({ start: from, end: to });
  }, [cursor]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();
    for (const e of entries) {
      if (!kinds.has(e.kind)) continue;
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    return map;
  }, [entries, kinds]);

  const selectedEntries = selected ? (byDate.get(selected) ?? []) : [];
  const today = new Date();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCursor((c) => subMonths(c, 1))}
            aria-label="Previous month"
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground ring-1 ring-border hover:bg-muted hover:text-foreground"
          >
            <ChevronLeft className="size-4" />
          </button>
          <span className="min-w-[9rem] text-center text-sm font-medium tracking-tight text-foreground">
            {format(cursor, "MMMM yyyy")}
          </span>
          <button
            type="button"
            onClick={() => setCursor((c) => addMonths(c, 1))}
            aria-label="Next month"
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground ring-1 ring-border hover:bg-muted hover:text-foreground"
          >
            <ChevronRight className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date())}
            className="ml-1 rounded-md px-2 py-1 text-xs text-muted-foreground ring-1 ring-border hover:bg-muted hover:text-foreground"
          >
            Today
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {(["shift", "task", "meeting"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() =>
                setKinds((prev) => {
                  const next = new Set(prev);
                  if (next.has(k)) next.delete(k);
                  else next.add(k);
                  return next;
                })
              }
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-medium transition-colors ring-1",
                kinds.has(k) ? "bg-foreground text-background ring-foreground" : "text-muted-foreground ring-border hover:bg-muted",
              )}
            >
              {KIND_LABEL[k]}s
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl ring-1 ring-border">
        <div className="grid grid-cols-7 bg-muted/40">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className="px-2 py-1.5 text-center font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const key = format(day, "yyyy-MM-dd");
            const list = byDate.get(key) ?? [];
            const outside = !isSameMonth(day, cursor);
            return (
              <button
                type="button"
                key={key}
                onClick={() => setSelected(key === selected ? null : key)}
                className={cn(
                  "flex min-h-[92px] flex-col gap-1 border-b border-r border-border p-1.5 text-left transition-colors last:border-r-0 hover:bg-muted/40",
                  outside && "bg-muted/20",
                  selected === key && "bg-foreground/[0.05]",
                )}
              >
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full font-mono text-[11px] tabular-nums",
                    isSameDay(day, today) ? "bg-foreground text-background" : outside ? "text-muted-foreground/50" : "text-muted-foreground",
                  )}
                >
                  {format(day, "d")}
                </span>
                {list.slice(0, 3).map((e) => (
                  <span key={e.id} className={cn("flex items-center gap-1 truncate text-[11px]", e.muted && "opacity-50")}>
                    <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: e.color }} aria-hidden />
                    <span className="truncate text-foreground">{e.title}</span>
                  </span>
                ))}
                {list.length > 3 && (
                  <span className="text-[11px] text-muted-foreground">+{list.length - 3} more</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {selected && (
        <div className="flex flex-col gap-1.5 rounded-xl bg-card p-4 ring-1 ring-border">
          <p className="text-sm font-medium tracking-tight text-foreground">
            {format(new Date(`${selected}T12:00:00`), "EEEE, MMMM d")}
          </p>
          {selectedEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
          ) : (
            selectedEntries.map((e) => (
              <Link
                key={e.id}
                href={e.href}
                className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted"
              >
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: e.color }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-foreground">{e.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{e.detail}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
                  {KIND_LABEL[e.kind]}
                </span>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}
