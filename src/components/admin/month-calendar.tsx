"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek, subMonths,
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

// "Today" is the school's calendar day, not the viewer's clock.
const SCHOOL_TIME_ZONE = "America/Los_Angeles";
function schoolToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SCHOOL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}
const dayAt = (key: string) => new Date(`${key}T12:00:00`);

const KIND_LABEL: Record<CalendarEntry["kind"], string> = {
  shift: "Shift",
  task: "Task",
  meeting: "Meeting",
};

export function MonthCalendar({
  entries,
  initialMonth,
  selectedDate,
}: {
  entries: CalendarEntry[];
  initialMonth: string | null;
  selectedDate: string | null;
}) {
  const router = useRouter();
  const [cursor, setCursor] = useState(() => {
    const parsed = initialMonth ? dayAt(`${initialMonth}-01`) : dayAt(schoolToday());
    return Number.isNaN(parsed.getTime()) ? dayAt(schoolToday()) : parsed;
  });
  const [kinds, setKinds] = useState<Set<CalendarEntry["kind"]>>(new Set(["shift", "task", "meeting"]));
  const [direction, setDirection] = useState<"next" | "previous">("next");

  function changeMonth(next: Date) {
    setDirection(next.getTime() >= cursor.getTime() ? "next" : "previous");
    setCursor(next);
  }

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

  const todayKey = schoolToday();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => changeMonth(subMonths(cursor, 1))}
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
            onClick={() => changeMonth(addMonths(cursor, 1))}
            aria-label="Next month"
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground ring-1 ring-border hover:bg-muted hover:text-foreground"
          >
            <ChevronRight className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => changeMonth(dayAt(schoolToday()))}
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
              aria-pressed={kinds.has(k)}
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
        <div key={format(cursor, "yyyy-MM")} data-dir={direction} className="t-calendar-grid grid grid-cols-7">
          {days.map((day) => {
            const key = format(day, "yyyy-MM-dd");
            const list = byDate.get(key) ?? [];
            const outside = !isSameMonth(day, cursor);
            return (
              <Cell
                key={key}
                dayKey={key}
                interactive={list.length > 0}
                onOpen={() => router.push(list.length === 1 ? list[0].href : `/admin/calendar?date=${key}`)}
                className={cn(
                  "flex min-h-[92px] flex-col gap-1 border-b border-r border-border p-1.5 text-left transition-colors duration-150 last:border-r-0",
                  list.length > 0 && "hover:bg-muted/40",
                  outside && "bg-muted/20",
                  selectedDate === key && "bg-foreground/[0.05]",
                )}
                today={key === todayKey}
              >
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full font-mono text-[11px] tabular-nums",
                    key === todayKey ? "bg-foreground text-background" : outside ? "text-muted-foreground/50" : "text-muted-foreground",
                  )}
                >
                  {format(day, "d")}
                </span>
                {list.slice(0, 3).map((e) => (
                  <span key={e.id} className={cn("flex items-center gap-1 truncate text-[11px]", e.muted && "opacity-50")}>
                    <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: e.color }} aria-hidden />
                    {/* Below `sm` the cell is too narrow for readable text (1-3 char
                        fragments); show just the color dot there and rely on tapping
                        the day to see full titles. */}
                    <span className="hidden truncate text-foreground sm:inline">{e.title}</span>
                  </span>
                ))}
                {list.length > 3 && (
                  <span className="text-[11px] text-muted-foreground">+{list.length - 3} more</span>
                )}
              </Cell>
            );
          })}
        </div>
      </div>

    </div>
  );
}

function Cell({
  dayKey, today, interactive, onOpen, className, children,
}: {
  dayKey: string; today: boolean; interactive: boolean; onOpen: () => void; className: string; children: React.ReactNode;
}) {
  const data = { "data-day": dayKey, "data-today": today ? "true" : undefined };
  if (!interactive) return <div {...data} className={className}>{children}</div>;
  return <button type="button" {...data} onClick={onOpen} className={className}>{children}</button>;
}
