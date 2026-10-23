import Link from "next/link";
import { Suspense } from "react";
import { format } from "date-fns";
import { AlertTriangleIcon, ClockIcon } from "lucide-react";
import { db } from "@/lib/data";
import { pacificToday } from "@/lib/data/core";
import { CalendarQrLauncher } from "@/components/admin/calendar-qr-launcher";
import { MonthCalendar, type CalendarEntry } from "@/components/admin/month-calendar";
import { NewEventButton } from "@/components/admin/opportunity-planner/planner-launcher";
import { NewEventButtonWithCalendar } from "@/components/admin/opportunity-planner/load-day-types";
import { bucketOpportunities } from "@/lib/opportunity-buckets";
import { weekKeyOf } from "@/lib/data/core/tables";
import type { LtaSlot } from "@/lib/data/core/lta-rota";
import { schoolDateOf, schoolDateSchema } from "@/lib/opportunities/schedule";
import { cn } from "@/lib/utils";
import type { OpportunityWithCounts } from "@/lib/types";
import { Skeleton } from "@/components/ui/skeleton";

type CalendarSearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * One month view of shifts — opportunities plotted by start date, with their
 * confirmed/capacity count so a staffing gap is visible before the day
 * arrives. Tasks and meetings aren't tracked as calendar entities yet, so
 * this feed is shifts-only.
 */
function toCalendarEntry(o: OpportunityWithCounts, now: number): CalendarEntry {
  return {
    id: o.id,
    date: schoolDateOf(o.startsAt),
    kind: "shift",
    title: o.title,
    detail: `${o.confirmedCount}/${o.capacity} confirmed`,
    color: o.color,
    href: `/admin/signups?opportunityId=${o.id}`,
    muted: o.status === "archived" || o.status === "draft" || new Date(o.endsAt).getTime() < now,
  };
}

function ltaCalendarEntry(slot: LtaSlot, tableName: string): CalendarEntry {
  return {
    id: `lta-${slot.date}`,
    date: slot.date,
    kind: "lta",
    title: `LTA: ${tableName}`,
    detail: "Lunch",
    color: "var(--forest)",
    href: "/admin/tables",
    muted: false,
  };
}

const shiftDay = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// Bucketing below is keyed off Date.now(), so the "upcoming"/"needs
// staffing" widgets have to be true the moment the page renders.
export const dynamic = "force-dynamic";

export default function AdminCalendarPage({ searchParams }: { searchParams: CalendarSearchParams }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-base font-medium text-foreground">Calendar</h1>
        <div className="flex items-center gap-2">
          <CalendarQrLauncher />
          <Suspense fallback={<NewEventButton />}>
            <NewEventButtonWithCalendar />
          </Suspense>
        </div>
      </div>
      <Suspense fallback={<CalendarFallback />}>
        <CalendarContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CalendarContent({ searchParams: searchParamsPromise }: { searchParams: CalendarSearchParams }) {
  const today = pacificToday();
  const [searchParams, opportunities, tables, slots] = await Promise.all([
    searchParamsPromise,
    db.listOpportunities({ includeHidden: true }),
    db.listTables(),
    db.listLtaSlots(weekKeyOf(shiftDay(today, -150)), weekKeyOf(shiftDay(today, 400))),
  ]);
  const rawMonth = searchParams.month;
  const candidateMonth = typeof rawMonth === "string" ? rawMonth : Array.isArray(rawMonth) ? rawMonth[0] : null;
  const monthParam = candidateMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(candidateMonth) ? candidateMonth : null;
  const rawDate = searchParams.date;
  const candidateDate = typeof rawDate === "string" ? rawDate : Array.isArray(rawDate) ? rawDate[0] : null;
  const parsedDate = schoolDateSchema.safeParse(candidateDate);
  const selectedDate = parsedDate.success ? parsedDate.data : null;
  // Use one instant for the entire render so an event cannot cross from active
  // to past between the calendar mapping and the summary bucketing below.
  // eslint-disable-next-line react-hooks/purity -- per-request render, see `dynamic` above
  const now = Date.now();
  const names = new Map(tables.map((t) => [t.id, t.name]));
  const entries = [
    ...opportunities.map((opportunity) => toCalendarEntry(opportunity, now)),
    ...slots.flatMap((slot) => (names.has(slot.tableId) ? [ltaCalendarEntry(slot, names.get(slot.tableId)!)] : [])),
  ];
  const dayEntries = selectedDate ? entries.filter((e) => e.date === selectedDate) : [];

  const buckets = bucketOpportunities(opportunities, now);
  const upcoming = [...buckets.active, ...buckets.full, ...buckets.later]
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 6);
  // Same window as "upcoming", but only the ones nobody's signed up for —
  // the gap that's easy to miss scanning the grid itself.
  const needsStaffing = [...buckets.active, ...buckets.full]
    .filter((o) => o.confirmedCount === 0)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 6);

  return (
    <>
      <MonthCalendar entries={entries} initialMonth={monthParam ?? null} selectedDate={selectedDate ?? null} />
      {selectedDate ? (
        <section className="t-calendar-day-detail flex flex-col gap-1.5 rounded-xl bg-card p-4 ring-1 ring-border">
          <h3 className="text-sm font-medium tracking-tight text-foreground">
            {format(new Date(`${selectedDate}T12:00:00`), "EEEE, MMMM d")}
          </h3>
          {dayEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
          ) : (
            dayEntries.map((entry) => (
              <Link
                key={entry.id}
                href={entry.href}
                className="flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-muted"
              >
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: entry.color }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-foreground">{entry.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{entry.detail}</span>
                </span>
              </Link>
            ))
          )}
        </section>
      ) : null}

      {/* The grid alone leaves a lot of empty canvas below it, especially in
          months with few shifts — these two panels give that space a job
          instead of sitting blank. */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-border">
          <h3 className="flex items-center gap-1.5 text-sm font-medium tracking-tight text-foreground">
            <ClockIcon className="size-4 text-muted-foreground" aria-hidden />
            Upcoming shifts
          </h3>
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
          ) : (
            <ul className="flex flex-col">
              {upcoming.map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/admin/signups?opportunityId=${o.id}`}
                    className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: o.color }} aria-hidden />
                      <span className="truncate text-foreground">{o.title}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {format(new Date(`${schoolDateOf(o.startsAt)}T12:00:00`), "MMM d")} · {o.confirmedCount}/{o.capacity}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-border">
          <h3 className="flex items-center gap-1.5 text-sm font-medium tracking-tight text-foreground">
            <AlertTriangleIcon className="size-4 text-amber-600 " aria-hidden />
            Needs staffing
          </h3>
          {needsStaffing.length === 0 ? (
            <p className="text-sm text-muted-foreground">Everything upcoming has at least one signup.</p>
          ) : (
            <ul className="flex flex-col">
              {needsStaffing.map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/admin/signups?opportunityId=${o.id}`}
                    className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: o.color }} aria-hidden />
                      <span className="truncate text-foreground">{o.title}</span>
                    </span>
                    <span className={cn("shrink-0 text-xs text-muted-foreground", "text-destructive")}>
                      {format(new Date(`${schoolDateOf(o.startsAt)}T12:00:00`), "MMM d")} · 0/{o.capacity}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function CalendarFallback() {
  return (
    <>
      <Skeleton className="h-96 w-full rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-40 w-full rounded-xl" /><Skeleton className="h-40 w-full rounded-xl" /></div>
    </>
  );
}
