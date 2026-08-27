import { Wide, PageHeader } from "@/components/shell/page-header";
import { MonthCalendar, type CalendarEntry } from "@/components/admin/month-calendar";
import { db } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { roundUpHours } from "@/lib/hours";
import { EmptyState } from "@/components/shell/empty-state";
import Link from "next/link";
import { format } from "date-fns";

/**
 * One month view for everything ASB does on a given day.
 *
 * Right now those dates live in four places — the signup board, the paperwork
 * tracker's "dates and times" column, the minutes, and Mr. Pham's head. The
 * value of putting them on one grid isn't prettiness, it's collision-spotting:
 * you find out that the fundraiser and the away game are the same afternoon
 * while you can still move one of them.
 */
export default async function AdminCalendarPage(props: PageProps<"/admin/calendar">) {
  const searchParams = await props.searchParams;
  const selectedDate = typeof searchParams.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date)
    ? searchParams.date
    : null;
  const monthParam = selectedDate?.slice(0, 7) ?? (typeof searchParams.month === "string" ? searchParams.month : null);

  const opportunities = await db.listOpportunities({ includeHidden: true });
  const tasks = ops.listTasks();
  const meetings = ops.listMeetings();

  const entries: CalendarEntry[] = [
    ...opportunities.map((o) => ({
      id: o.id,
      date: o.startsAt.slice(0, 10),
      kind: "shift" as const,
      title: o.title,
      detail: `${o.location} · ${roundUpHours(o.hoursValue)}h · ${o.confirmedCount}/${o.capacity}`,
      color: o.color,
      href: `/admin/signups?opportunityId=${o.id}`,
      muted: o.status === "draft" || o.status === "archived",
    })),
    ...tasks.map((t) => ({
      id: t.id,
      date: t.dueOn,
      kind: "task" as const,
      title: t.title,
      detail: t.assigneeEmails.length ? `${t.acceptedBy.length}/${t.assigneeEmails.length} accepted` : "unassigned",
      color: "#495057",
      href: "/admin/tasks",
      muted: t.status === "done",
    })),
    ...meetings.map((m) => ({
      id: m.id,
      date: m.date,
      kind: "meeting" as const,
      title: `ASB Meeting #${m.number}`,
      detail: `${m.counts.rpos} RPOs · ${m.counts.activations} activations`,
      color: "#1c7ed6",
      href: "/admin/paperwork",
      muted: false,
    })),
  ];

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Calendar"
        subtitle="Shifts, delegated tasks and exec meetings on one grid — so a clash is visible before it happens."
      />
      <MonthCalendar entries={entries} initialMonth={monthParam} selectedDate={selectedDate} />
      {selectedDate && <CalendarDayPanel date={selectedDate} entries={entries.filter((entry) => entry.date === selectedDate)} />}
    </Wide>
  );
}

function CalendarDayPanel({ date, entries }: { date: string; entries: CalendarEntry[] }) {
  return (
    <section className="flex flex-col gap-1.5 rounded-xl bg-card p-4 ring-1 ring-border">
      <h2 className="text-sm font-medium tracking-tight text-foreground">{format(new Date(`${date}T12:00:00`), "EEEE, MMMM d")}</h2>
      {entries.length === 0 ? (
        <EmptyState title="Nothing scheduled." hint="Shifts, delegated tasks and ASB meetings appear here when they are dated." className="py-6" />
      ) : (
        entries.map((entry) => (
          <Link key={`${entry.kind}-${entry.id}`} href={entry.href} className="flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-muted">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: entry.color }} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-foreground">{entry.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{entry.detail}</span>
            </span>
            <span className="shrink-0 font-mono text-[10px] uppercase tracking-wide text-muted-foreground">{entry.kind}</span>
          </Link>
        ))
      )}
    </section>
  );
}
