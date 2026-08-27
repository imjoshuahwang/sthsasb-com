import Link from "next/link";
import { format } from "date-fns";
import { Wide, PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/shell/empty-state";
import { AttendanceSheet, type AttendanceEvent } from "@/components/admin/attendance-sheet";
import { db } from "@/lib/data";
import { roundUpHours } from "@/lib/hours";

/**
 * End-of-day verification.
 *
 * This is the single most load-bearing screen in the product: signing up does
 * not award hours, so a shift nobody checks off is a shift nobody got credit
 * for. It is built to be finished in under a minute — one list, two buttons
 * per student, a "everyone showed" bulk action for the common case, and a
 * count of what's left so it's obvious when you're done.
 */
export default async function AdminTodayPage(props: PageProps<"/admin/today">) {
  const searchParams = await props.searchParams;
  const dateParam = typeof searchParams.date === "string" ? searchParams.date : null;

  // Server Component, rendered fresh per request, so the clock can't go stale.
  const today = new Date();
  const day = dateParam ?? today.toISOString().slice(0, 10);
  const dayStart = new Date(`${day}T00:00:00`).getTime();
  const dayEnd = dayStart + 24 * 60 * 60 * 1000;

  const opportunities = await db.listOpportunities({ includeHidden: true });

  // Everything that happened on the chosen day, plus anything older that is
  // still unverified — an unchecked shift from last Tuesday does not stop
  // being your problem just because the calendar moved on.
  const onDay = opportunities.filter((o) => {
    const t = new Date(o.startsAt).getTime();
    return t >= dayStart && t < dayEnd;
  });

  const events: AttendanceEvent[] = [];
  const overdue: AttendanceEvent[] = [];
  // eslint-disable-next-line react-hooks/purity -- see the note above
  const now = Date.now();

  for (const o of opportunities) {
    const roster = await db.listSignups(o.id);
    const active = roster.filter((s) => s.state === "active");
    if (active.length === 0) continue;
    const event: AttendanceEvent = {
      id: o.id,
      title: o.title,
      location: o.location,
      color: o.color,
      whenLabel: `${format(new Date(o.startsAt), "h:mm a")}–${format(new Date(o.endsAt), "h:mm a")}`,
      dateLabel: format(new Date(o.startsAt), "EEE, MMM d"),
      hoursValue: roundUpHours(o.hoursValue),
      students: active.map((s) => ({
        signupId: s.id,
        name: s.studentName,
        email: s.studentEmail,
        slot: s.slot,
        position: s.position,
        attended: s.attended,
      })),
    };
    if (onDay.some((x) => x.id === o.id)) events.push(event);
    else if (new Date(o.endsAt).getTime() < now && active.some((s) => s.attended === null)) overdue.push(event);
  }

  const totalPending = events.reduce((n, e) => n + e.students.filter((s) => s.attended === null).length, 0);
  const overduePending = overdue.reduce((n, e) => n + e.students.filter((s) => s.attended === null).length, 0);
  const prev = new Date(dayStart - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const next = new Date(dayEnd).toISOString().slice(0, 10);

  // Three states, not two. "Everything is signed off" was showing on days
  // where nothing had been scheduled in the first place — a clean bill of
  // health for a day that never happened — and it was still showing it with
  // four unverified students from earlier in the week listed underneath.
  const standing =
    events.length === 0
      ? "nothing was scheduled"
      : totalPending === 0
        ? "everything on this day is signed off"
        : `${totalPending} still to check off`;
  const subtitle = `${format(new Date(`${day}T12:00:00`), "EEEE, MMMM d")} · ${standing}${
    overduePending ? ` · ${overduePending} older still waiting` : ""
  }`;

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Verify attendance"
        subtitle={subtitle}
        actions={
          <div className="flex items-center gap-1">
            <Link
              href={`/admin/today?date=${prev}`}
              className="rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground"
            >
              ← Previous day
            </Link>
            <Link
              href={`/admin/today?date=${next}`}
              className="rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground"
            >
              Next day →
            </Link>
          </div>
        }
      />

      {events.length === 0 ? (
        <EmptyState
          title="Nothing ran on this day."
          hint="Shifts show up here on the day they happen. Anything older that's still unchecked appears below."
        />
      ) : (
        <div className="flex flex-col gap-4">
          {events.map((e) => (
            <AttendanceSheet key={e.id} event={e} />
          ))}
        </div>
      )}

      {overdue.length > 0 && (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-medium tracking-tight text-foreground">
              Still unverified from earlier
            </h2>
            <p className="text-xs text-muted-foreground">
              These already happened and nobody has been credited yet.
            </p>
          </div>
          {overdue.map((e) => (
            <AttendanceSheet key={e.id} event={e} overdue />
          ))}
        </section>
      )}
    </Wide>
  );
}
