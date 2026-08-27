import Link from "next/link";
import { notFound } from "next/navigation";
import { format, formatDistanceToNowStrict } from "date-fns";
import { ArrowLeft, CalendarPlus } from "lucide-react";
import { Narrow, PageHeader } from "@/components/shell/page-header";
import { StatTile } from "@/components/shell/stat-tile";
import { StudentProfileEditor } from "@/components/admin/student-profile-editor";
import { db } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { currentSemester, formatHours, goalPercent, roundUpHours } from "@/lib/hours";
import { cn } from "@/lib/utils";

/**
 * One student, everything about them in one place. This is where every count
 * on the dashboard eventually bottoms out — "23 students with zero hours" is
 * only useful if clicking through gets you to a name, a period, a phone-a-
 * friend, and the button that fixes it.
 */
export default async function StudentDetailPage(props: PageProps<"/admin/students/[email]">) {
  const { email: rawEmail } = await props.params;
  const email = decodeURIComponent(rawEmail).toLowerCase();

  const record = ops.getStudent(email);
  const [{ entries, total }, signups] = await Promise.all([
    db.getHours(email),
    db.listSignupsForStudent(email),
  ]);
  if (!record && entries.length === 0 && signups.length === 0) notFound();

  const name = record?.name ?? entries[0]?.studentName ?? signups[0]?.studentName ?? email;
  const semester = currentSemester(new Date().toISOString());
  const semStart = new Date(semester.startsAt).getTime();
  const semEnd = new Date(semester.endsAt).getTime();
  const semesterTotal = roundUpHours(
    entries
      .filter((h) => {
        const t = new Date(h.createdAt).getTime();
        return t >= semStart && t < semEnd;
      })
      .reduce((sum, h) => sum + h.hours, 0),
  );

  // Server Component, rendered fresh per request, so the clock can't go stale.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const now = Date.now();
  const upcoming = signups.filter((s) => new Date(s.opportunity.startsAt).getTime() >= now);
  const past = signups.filter((s) => new Date(s.opportunity.startsAt).getTime() < now);
  const noShows = past.filter((s) => s.attended === false).length;
  const unverified = past.filter((s) => s.attended === null).length;

  return (
    <Narrow className="flex flex-col gap-6">
      <Link
        href="/admin/students"
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" /> Back to the roster
      </Link>

      <PageHeader
        title={name}
        subtitle={
          <span className="font-mono text-xs">{email}</span>
        }
        actions={
          <Link
            href="/admin/hours"
            className="rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground"
          >
            Adjust hours
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          label={semester.label}
          value={formatHours(semesterTotal)}
          sub={`${goalPercent(semesterTotal, semester.hoursGoal)}% of the ${semester.hoursGoal}h goal`}
          tone={semesterTotal === 0 ? "warn" : "default"}
        />
        <StatTile label="All time" value={formatHours(total)} sub={`${entries.length} entries`} />
        <StatTile label="Signups" value={signups.length} sub={`${upcoming.length} upcoming`} />
        <StatTile
          label="No-shows"
          value={noShows}
          sub={unverified ? `${unverified} unverified` : "none pending"}
          tone={noShows > 1 ? "warn" : "default"}
        />
      </div>

      {record ? (
        <StudentProfileEditor record={record} />
      ) : (
        <p className="rounded-xl bg-[#fffbeb] px-3.5 py-2.5 text-sm text-[#92400e] ring-1 ring-[#fde68a]">
          This student has hours or signups but no roster record — they were credited before they ever
          signed in. Their grade, period and officer role are unknown until they do.
        </p>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium tracking-tight text-foreground">Hours</h2>
        {entries.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            No hours yet.
          </p>
        ) : (
          <div className="overflow-hidden rounded-xl ring-1 ring-border">
            {entries.map((h) => (
              <div key={h.id} className="flex items-center gap-3 border-b border-border px-3 py-2 last:border-b-0">
                <span
                  className={cn(
                    "w-10 shrink-0 text-right font-mono text-sm tabular-nums",
                    h.hours < 0 ? "text-destructive" : "text-foreground",
                  )}
                >
                  {h.hours >= 0 ? "+" : ""}
                  {roundUpHours(h.hours)}h
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                  {h.opportunityTitle ?? h.note ?? "Adjustment"}
                </span>
                <span className="shrink-0 text-xs capitalize text-muted-foreground">
                  {h.source.replace("_", " ")}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                  {format(new Date(h.createdAt), "MMM d, yyyy")}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium tracking-tight text-foreground">Signups</h2>
          {upcoming.length > 0 && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <CalendarPlus className="size-3.5" /> {upcoming.length} upcoming
            </span>
          )}
        </div>
        {signups.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            Never signed up for anything.
          </p>
        ) : (
          <div className="overflow-hidden rounded-xl ring-1 ring-border">
            {[...signups]
              .sort((a, b) => b.opportunity.startsAt.localeCompare(a.opportunity.startsAt))
              .map((s) => (
                <div key={s.id} className="flex items-center gap-3 border-b border-border px-3 py-2 last:border-b-0">
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: s.opportunity.color }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-foreground">{s.opportunity.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {format(new Date(s.opportunity.startsAt), "EEE, MMM d")} · {s.opportunity.location} ·{" "}
                      {s.slot === "waitlist" ? `waitlist #${s.position}` : "confirmed"}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 text-xs",
                      s.attended === true
                        ? "text-[#15803d]"
                        : s.attended === false
                          ? "text-destructive"
                          : "text-muted-foreground",
                    )}
                  >
                    {s.attended === true ? "Attended" : s.attended === false ? "No-show" : "Not marked"}
                  </span>
                </div>
              ))}
          </div>
        )}
      </section>

      {record && (
        <p className="text-xs text-muted-foreground">
          Roster record created {formatDistanceToNowStrict(new Date(record.createdAt))} ago.
        </p>
      )}
    </Narrow>
  );
}
