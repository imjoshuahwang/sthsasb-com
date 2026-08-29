import Link from "next/link";
import { format } from "date-fns";
import { db } from "@/lib/data";
import { MonthCalendar, type CalendarEntry } from "@/components/admin/month-calendar";
import type { OpportunityWithCounts } from "@/lib/types";

/**
 * One month view of shifts — opportunities plotted by start date, with their
 * confirmed/capacity count so a staffing gap is visible before the day
 * arrives. Tasks and meetings aren't tracked as calendar entities yet, so
 * this feed is shifts-only.
 */
function toCalendarEntry(o: OpportunityWithCounts): CalendarEntry {
  return {
    id: o.id,
    date: o.startsAt.slice(0, 10),
    kind: "shift",
    title: o.title,
    detail: `${o.confirmedCount}/${o.capacity} confirmed`,
    color: o.color,
    href: `/admin/signups?opportunityId=${o.id}`,
    muted: o.status === "archived" || o.status === "draft" || new Date(o.endsAt).getTime() < Date.now(),
  };
}

export default async function AdminCalendarPage(props: PageProps<"/admin/calendar">) {
  const searchParams = await props.searchParams;
  const rawMonth = searchParams.month;
  const monthParam = typeof rawMonth === "string" ? rawMonth : Array.isArray(rawMonth) ? rawMonth[0] : null;
  const rawDate = searchParams.date;
  const selectedDate = typeof rawDate === "string" ? rawDate : Array.isArray(rawDate) ? rawDate[0] : null;

  const opportunities = await db.listOpportunities({ includeHidden: true });
  const entries = opportunities.map(toCalendarEntry);
  const dayEntries = selectedDate ? entries.filter((e) => e.date === selectedDate) : [];

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-base font-medium text-foreground">Calendar</h2>
      <MonthCalendar entries={entries} initialMonth={monthParam ?? null} selectedDate={selectedDate ?? null} />
      {selectedDate ? (
        <section className="flex flex-col gap-1.5 rounded-xl bg-card p-4 ring-1 ring-border">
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
    </div>
  );
}
