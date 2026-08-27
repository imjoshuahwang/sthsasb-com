import { Wide, PageHeader } from "@/components/shell/page-header";
import { MonthCalendar, type CalendarEntry } from "@/components/admin/month-calendar";
import { db } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { roundUpHours } from "@/lib/hours";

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
  const monthParam = typeof searchParams.month === "string" ? searchParams.month : null;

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
      <MonthCalendar entries={entries} initialMonth={monthParam} />
    </Wide>
  );
}
