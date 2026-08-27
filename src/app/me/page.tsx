import { redirect } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { CalendarPlus, Printer } from "lucide-react";
import { Narrow, PageHeader } from "@/components/shell/page-header";
import { StatTile } from "@/components/shell/stat-tile";
import { EmptyState } from "@/components/shell/empty-state";
import { HoursHistory } from "@/components/student/hours-history";
import { HoursReviewDialog } from "@/components/student/hours-review-dialog";
import { SignupRow } from "./signup-row";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { SEMESTERS, currentSemester, formatHours, goalPercent, roundUpHours } from "@/lib/hours";

export default async function MyHoursPage() {
  const session = await getSession();
  if (!session) redirect("/login?return=/me");
  // Staff don't have a semester hours goal, so this page has nothing to say to
  // them — their hours are a flat tally on the staff tab. Removing it from the
  // nav wasn't enough; the URL had to stop working for them too.
  if (session.isStaff) redirect("/admin/hours?tab=staff");

  const [{ entries, total }, mySignups] = await Promise.all([
    db.getHours(session.email),
    db.listSignupsForStudent(session.email),
  ]);

  // This Server Component runs fresh per request (no "use cache" on this
  // route), so reading the current time here is safe — it can't go stale the
  // way it would inside a cached/memoized render.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const now = Date.now();
  const semester = currentSemester(new Date(now).toISOString());

  const upcoming = mySignups
    .filter((s) => new Date(s.opportunity.startsAt).getTime() >= now)
    .sort((a, b) => a.opportunity.startsAt.localeCompare(b.opportunity.startsAt));
  const past = mySignups
    .filter((s) => new Date(s.opportunity.startsAt).getTime() < now)
    .sort((a, b) => b.opportunity.startsAt.localeCompare(a.opportunity.startsAt));

  // Attendance not yet marked on a shift that has already happened. This is
  // the single most common "why don't I have my hours" question, so it gets
  // named on the page instead of leaving the student to guess.
  const awaitingConfirmation = past.filter((s) => s.attended === null);

  const bySemester = SEMESTERS.map((sem) => {
    const from = new Date(sem.startsAt).getTime();
    const to = new Date(sem.endsAt).getTime();
    const rows = entries.filter((h) => {
      const t = new Date(h.createdAt).getTime();
      return t >= from && t < to;
    });
    return { semester: sem, entries: rows, total: roundUpHours(rows.reduce((sum, h) => sum + h.hours, 0)) };
  }).filter((b) => b.entries.length > 0 || b.semester.id === semester.id);

  const thisSemester = bySemester.find((b) => b.semester.id === semester.id);
  const semesterTotal = thisSemester?.total ?? 0;
  const pct = goalPercent(semesterTotal, semester.hoursGoal);
  const remaining = Math.max(0, semester.hoursGoal - semesterTotal);

  return (
    <Narrow className="flex flex-col gap-6">
      <PageHeader
        title="My Hours"
        subtitle={`${session.name} · ${semester.label}`}
        actions={
          <>
            {upcoming.length > 0 && (
              <a
                href="/api/ics"
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground"
              >
                <CalendarPlus className="size-3.5" /> All to calendar
              </a>
            )}
            <Link
              href="/me/print"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground"
            >
              <Printer className="size-3.5" /> Printable summary
            </Link>
          </>
        }
      />

      <div className="rounded-xl bg-card p-5 ring-1 ring-border">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              {semester.label}
            </p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="text-4xl font-semibold tracking-tight tabular-nums text-foreground">{semesterTotal}</span>
              <span className="text-sm text-muted-foreground">of {semester.hoursGoal} hours</span>
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            {remaining === 0 ? "Goal met." : `${remaining}h to go · about ${Math.ceil(remaining / 2)} more shift${Math.ceil(remaining / 2) === 1 ? "" : "s"}.`}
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
            aria-label={`${semesterTotal} of ${semester.hoursGoal} hours this semester`}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="This semester" value={formatHours(semesterTotal)} sub={semester.label} />
        <StatTile label="All time" value={formatHours(total)} sub={`${entries.length} entries`} />
        <StatTile label="Upcoming" value={upcoming.length} sub="signups booked" />
        <StatTile
          label="Awaiting sign-off"
          value={awaitingConfirmation.length}
          tone={awaitingConfirmation.length ? "warn" : "default"}
          sub={awaitingConfirmation.length ? "shifts not yet confirmed" : "nothing pending"}
        />
      </div>

      {awaitingConfirmation.length > 0 && (
        <div className="rounded-xl bg-[#fffbeb] p-3.5 text-sm ring-1 ring-[#fde68a]">
          <p className="font-medium text-[#b45309]">
            {awaitingConfirmation.length} shift{awaitingConfirmation.length === 1 ? "" : "s"} you attended {awaitingConfirmation.length === 1 ? "hasn't" : "haven't"} been signed off yet.
          </p>
          <p className="mt-0.5 text-[#92400e]">
            Signing up doesn&apos;t award hours — an adult has to confirm you were there. This usually
            happens the same week. If it&apos;s been longer, ask for a review below.
          </p>
        </div>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium tracking-tight text-foreground">Upcoming signups</h2>
        {upcoming.length === 0 ? (
          <EmptyState
            title="Nothing booked."
            hint="Every shift you sign up for shows here, with a cancel button and an add-to-calendar link."
            action={
              <Link href="/" className="text-sm font-medium text-primary hover:underline">
                Browse opportunities →
              </Link>
            }
          />
        ) : (
          <div className="flex flex-col gap-2">
            {upcoming.map((s) => (
              <SignupRow key={s.id} signup={s} />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium tracking-tight text-foreground">Hours history</h2>
          <HoursReviewDialog studentName={session.name} />
        </div>
        <HoursHistory
          semesters={bySemester.map((b) => ({
            id: b.semester.id,
            label: b.semester.label,
            total: b.total,
            entries: b.entries.map((h) => ({
              id: h.id,
              what: h.opportunityTitle ?? h.note ?? "Adjustment",
              when: format(new Date(h.createdAt), "MMM d, yyyy"),
              hours: roundUpHours(h.hours),
              source: h.source,
            })),
          }))}
        />
      </section>

      {past.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium tracking-tight text-foreground">Past signups</h2>
          <div className="overflow-hidden rounded-xl ring-1 ring-border">
            {past.slice(0, 12).map((s) => (
              <div key={s.id} className="flex items-center gap-3 border-b border-border px-3 py-2 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-foreground">{s.opportunity.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {format(new Date(s.opportunity.startsAt), "EEE, MMM d")} · {s.opportunity.location}
                  </p>
                </div>
                <span
                  className={
                    s.attended === true
                      ? "shrink-0 text-xs text-[#15803d]"
                      : s.attended === false
                        ? "shrink-0 text-xs text-muted-foreground"
                        : "shrink-0 text-xs text-[#b45309]"
                  }
                >
                  {s.attended === true ? "Confirmed" : s.attended === false ? "Marked absent" : "Not yet signed off"}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </Narrow>
  );
}
