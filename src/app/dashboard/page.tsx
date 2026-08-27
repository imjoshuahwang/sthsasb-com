import { redirect } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowRight, CalendarPlus, Check, Clock, X } from "lucide-react";
import { Narrow, PageHeader } from "@/components/shell/page-header";
import { StatTile } from "@/components/shell/stat-tile";
import { EmptyState } from "@/components/shell/empty-state";
import { SpotsBadge } from "@/components/cards/spots-badge";
import { TaskResponse } from "@/components/student/task-response";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { db } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { getSession } from "@/lib/auth";
import { currentSemester, formatHours, goalPercent, roundUpHours } from "@/lib/hours";

/**
 * The student's home. One question answered above the fold — "where do I
 * stand?" — then only the things that need a decision from them today:
 * what they're committed to, what they've been asked to do, and where to get
 * more hours if they're short.
 */
export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login?return=/dashboard");
  if (session.isStaff) redirect("/admin");

  const nowIso = new Date().toISOString();
  const semester = currentSemester(nowIso);

  const [{ entries, total }, mySignups, opportunities, leaderboard] = await Promise.all([
    db.getHours(session.email),
    db.listSignupsForStudent(session.email),
    db.listOpportunities(),
    db.leaderboard(),
  ]);

  const semStart = new Date(semester.startsAt).getTime();
  const semEnd = new Date(semester.endsAt).getTime();
  const semesterEntries = entries.filter((h) => {
    const t = new Date(h.createdAt).getTime();
    return t >= semStart && t < semEnd;
  });
  const semesterTotal = roundUpHours(semesterEntries.reduce((sum, h) => sum + h.hours, 0));
  const pct = goalPercent(semesterTotal, semester.hoursGoal);
  const remaining = Math.max(0, semester.hoursGoal - semesterTotal);

  // Server Component, rendered fresh per request, so the clock can't go stale.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const now = Date.now();
  const upcoming = mySignups
    .filter((s) => new Date(s.opportunity.startsAt).getTime() >= now)
    .sort((a, b) => a.opportunity.startsAt.localeCompare(b.opportunity.startsAt));
  const nextUp = upcoming[0] ?? null;

  const openSoon = opportunities
    .filter((o) => o.status === "open" && o.spotsLeft > 0 && new Date(o.startsAt).getTime() >= now)
    .filter((o) => !mySignups.some((s) => s.opportunityId === o.id))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 3);

  const myTasks = ops.listTasks().filter((t) => t.assigneeEmails.includes(session.email) && t.status !== "done");

  return (
    <Narrow className="flex flex-col gap-6">
      <PageHeader
        title={`${greeting()}, ${session.name.split(" ")[0]}`}
        subtitle={`${semester.label} · ${semesterTotal === 0 ? "no hours earned yet" : `${formatHours(semesterTotal)} earned`} this semester`}
      />

      {/* Standing. The hero number, then the bar, then the sentence that says
          what to do about it — a percentage alone doesn't tell anyone to act. */}
      <div className="rounded-xl bg-card p-5 ring-1 ring-border">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              {semester.label} hours
            </p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="text-4xl font-semibold tracking-tight tabular-nums text-foreground">{semesterTotal}</span>
              <span className="text-sm text-muted-foreground">of {semester.hoursGoal} hours</span>
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            {remaining === 0
              ? "Goal met — anything else is extra."
              : `${remaining}h to go · about ${Math.ceil(remaining / 2)} more shift${Math.ceil(remaining / 2) === 1 ? "" : "s"}.`}
          </p>
        </div>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500"
            style={{ width: `${pct}%` }}
            role="progressbar"
            aria-valuenow={semesterTotal}
            aria-valuemin={0}
            aria-valuemax={semester.hoursGoal}
            aria-label={`${semesterTotal} of ${semester.hoursGoal} hours`}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Upcoming" value={upcoming.length} sub={upcoming.length ? "signups on your calendar" : "nothing booked"} href="/me" />
        <StatTile label="All-time" value={formatHours(total)} sub="every semester" href="/me" />
        <StatTile label="Class average" value={formatHours(leaderboard.classAverage)} sub="students with any hours" href="/leaderboard" />
        <StatTile
          label="Asked of you"
          value={myTasks.length}
          sub={myTasks.length ? "tasks need an answer" : "nothing pending"}
          tone={myTasks.length ? "warn" : "default"}
        />
      </div>

      {/* Next up */}
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium tracking-tight text-foreground">Next up</h2>
        {nextUp ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-4 ring-1 ring-border">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: nextUp.opportunity.color }} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{nextUp.opportunity.title}</p>
              <p className="truncate text-xs text-muted-foreground">
                {formatOpportunityWhen(nextUp.opportunity.startsAt, nextUp.opportunity.endsAt)} · {nextUp.opportunity.location}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[11px] font-medium text-foreground">
              {nextUp.slot === "waitlist" ? `Waitlist #${nextUp.position}` : "Confirmed"}
            </span>
            <a
              href={`/api/ics?signup=${nextUp.id}`}
              className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground"
            >
              <CalendarPlus className="size-3.5" /> Add to calendar
            </a>
          </div>
        ) : (
          <EmptyState
            title="Nothing on your calendar."
            hint="Pick up a shift and it shows here with a one-tap add-to-calendar."
            action={
              <Link href="/" className="text-sm font-medium text-primary hover:underline">
                Browse opportunities →
              </Link>
            }
          />
        )}
      </section>

      {/* Delegated tasks */}
      {myTasks.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium tracking-tight text-foreground">Asked of you</h2>
          <div className="flex flex-col gap-1.5">
            {myTasks.map((task) => {
              const accepted = task.acceptedBy.includes(session.email);
              const declined = task.declinedBy.includes(session.email);
              return (
                <div key={task.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-card px-3 py-2.5 ring-1 ring-border">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{task.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {format(new Date(`${task.dueOn}T12:00:00`), "EEE, MMM d")} · {task.detail}
                    </p>
                  </div>
                  {accepted ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs text-[#15803d]">
                      <Check className="size-3.5" /> You said yes
                    </span>
                  ) : declined ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                      <X className="size-3.5" /> You passed
                    </span>
                  ) : (
                    <TaskResponse taskId={task.id} />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Suggested shifts, only when they're short */}
      {remaining > 0 && openSoon.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium tracking-tight text-foreground">
            {remaining}h short — these are open
          </h2>
          <div className="flex flex-col gap-1.5">
            {openSoon.map((o) => (
              <Link
                key={o.id}
                href={`/o/${o.id}`}
                className="group flex items-center gap-3 rounded-lg bg-card px-3 py-2.5 ring-1 ring-border transition-colors hover:bg-muted/50"
              >
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: o.color }} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{o.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatOpportunityWhen(o.startsAt, o.endsAt)} · {o.location}
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                  <Clock className="size-3" /> {formatHours(o.hoursValue)}
                </span>
                <SpotsBadge opportunity={o} compact />
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </Narrow>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
