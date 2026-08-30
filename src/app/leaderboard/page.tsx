import { Narrow, PageHeader } from "@/components/shell/page-header";
import { StatTile } from "@/components/shell/stat-tile";
import { EmptyState } from "@/components/shell/empty-state";
import { GroupStandings, type GroupRow } from "@/components/leaderboard/group-standings";
import { LeaderboardTabs } from "@/components/leaderboard/leaderboard-tabs";
import { db, displayName } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { getSession } from "@/lib/auth";
import { classYearForGrade, currentSemester, formatHours, roundUpHours } from "@/lib/hours";
import { cn } from "@/lib/utils";

/**
 * The leaderboard used to live as a sidebar card wedged next to the board,
 * where it competed with the thing students actually came to do. It's its own
 * tab now — reachable when you want it, invisible when you don't.
 *
 * Names are first-name + last-initial, everywhere, always. A full name next to
 * an hours count is a student record on a public page.
 */
export default async function LeaderboardPage() {
  const [leaderboard, students, session] = await Promise.all([
    db.leaderboard(),
    db.listStudents(),
    getSession(),
  ]);
  const semester = currentSemester(new Date().toISOString());

  const ranked = students.filter((s) => s.totalHours > 0);
  const myIndex = session ? ranked.findIndex((s) => s.email === session.email) : -1;
  const me = myIndex >= 0 ? ranked[myIndex] : null;

  // Aggregate, not individual — a class or club total names no one, so this
  // carries none of the privacy weight the ranked list above does.
  const nowIso = new Date().toISOString();
  const hoursByEmail = new Map(students.map((s) => [s.email, s.totalHours]));
  const roster = ops.listStudents();

  const classTotals = new Map<number, { students: number; totalHours: number }>();
  const clubTotals = new Map<string, { students: number; totalHours: number }>();
  for (const r of roster) {
    const hours = hoursByEmail.get(r.email) ?? 0;
    const classYear = classYearForGrade(r.grade, nowIso);
    const cls = classTotals.get(classYear) ?? { students: 0, totalHours: 0 };
    cls.students += 1;
    cls.totalHours += hours;
    classTotals.set(classYear, cls);
    for (const club of r.clubs) {
      const c = clubTotals.get(club) ?? { students: 0, totalHours: 0 };
      c.students += 1;
      c.totalHours += hours;
      clubTotals.set(club, c);
    }
  }
  const byClass: GroupRow[] = [...classTotals.entries()]
    .map(([year, v]) => ({ label: `Class of ${year}`, ...v }))
    .sort((a, b) => b.totalHours - a.totalHours || a.label.localeCompare(b.label));
  const byClub: GroupRow[] = [...clubTotals.entries()]
    .map(([club, v]) => ({ label: club, ...v }))
    .sort((a, b) => b.totalHours - a.totalHours || a.label.localeCompare(b.label));

  // Teachers/staff log a flat number of hours per event, not a semester goal,
  // so they get their own ranked list rather than being folded into the
  // student one above.
  const staff = ops.listStaff();
  const staffHours = ops.listStaffHours();
  const staffHoursByEmail = new Map<string, number>();
  for (const entry of staffHours) {
    staffHoursByEmail.set(entry.staffEmail, (staffHoursByEmail.get(entry.staffEmail) ?? 0) + entry.hours);
  }
  const teacherRanked = staff
    .map((t) => ({ ...t, totalHours: staffHoursByEmail.get(t.email) ?? 0 }))
    .filter((t) => t.totalHours > 0)
    .sort((a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name));
  const teacherTopHours = teacherRanked[0]?.totalHours ?? 0;

  const studentsPanel = (
    <div key="students-panel" className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          label="Top earner"
          value={leaderboard.topEarner ? formatHours(leaderboard.topEarner.hours) : "—"}
          sub={leaderboard.topEarner?.displayName ?? "No hours logged yet"}
        />
        <StatTile
          label="Class average"
          value={formatHours(leaderboard.classAverage)}
          sub="Across students with any hours"
        />
        <StatTile label="Students earning" value={ranked.length} sub={`of ${students.length} on the board`} />
        <StatTile
          label="Your standing"
          value={me ? `#${myIndex + 1}` : "—"}
          sub={me ? `${formatHours(me.totalHours)} earned` : session ? "Earn an hour to appear" : "Sign in to see yours"}
          href={session ? "/me" : "/login"}
        />
      </div>

      {ranked.length === 0 ? (
        <EmptyState
          title="Nobody has earned hours yet this semester."
          hint="Hours appear here once an adult confirms attendance at a shift — signing up alone doesn't count."
        />
      ) : (
        <div className="overflow-hidden rounded-xl ring-1 ring-border">
          <ol>
            {ranked.slice(0, 25).map((s, i) => {
              const isMe = session?.email === s.email;
              const pct = ranked[0].totalHours > 0 ? (s.totalHours / ranked[0].totalHours) * 100 : 0;
              return (
                <li
                  key={s.email}
                  className={cn(
                    "relative flex items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0",
                    isMe && "bg-foreground/[0.04]",
                  )}
                >
                  {/* The bar is the magnitude; the number beside it is the value.
                      One hue, no rainbow, and it sits behind the text rather than
                      competing with it. */}
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 bg-primary/[0.07]"
                    style={{ width: `${pct}%` }}
                  />
                  <span className="relative w-6 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
                    {i + 1}
                  </span>
                  <span className="relative min-w-0 flex-1 truncate text-sm text-foreground">
                    {displayName(s.name)}
                    {isMe ? <span className="ml-1.5 text-xs text-muted-foreground">you</span> : null}
                  </span>
                  <span className="relative shrink-0 font-mono text-sm tabular-nums text-foreground">
                    {roundUpHours(s.totalHours)}
                    <span className="text-muted-foreground">h</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <GroupStandings byClass={byClass} byClub={byClub} />
    </div>
  );

  const teachersPanel = (
    <div key="teachers-panel" className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          label="Top earner"
          value={teacherRanked[0] ? formatHours(teacherRanked[0].totalHours) : "—"}
          sub={teacherRanked[0]?.name ?? "No hours logged yet"}
        />
        <StatTile label="Teachers earning" value={teacherRanked.length} sub={`of ${staff.length} on staff`} />
      </div>

      {teacherRanked.length === 0 ? (
        <EmptyState
          title="No staff hours logged yet this semester."
          hint="Staff hours are added from Hours → Staff by an admin, one chaperoned shift at a time."
        />
      ) : (
        <div className="overflow-hidden rounded-xl ring-1 ring-border">
          <ol>
            {teacherRanked.map((t, i) => {
              const pct = teacherTopHours > 0 ? (t.totalHours / teacherTopHours) * 100 : 0;
              return (
                <li
                  key={t.email}
                  className="relative flex items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0"
                >
                  <span aria-hidden className="absolute inset-y-0 left-0 bg-primary/[0.07]" style={{ width: `${pct}%` }} />
                  <span className="relative w-6 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
                    {i + 1}
                  </span>
                  <span className="relative min-w-0 flex-1 truncate text-sm text-foreground">
                    {t.name}
                    <span className="ml-1.5 text-xs text-muted-foreground">{t.department}</span>
                  </span>
                  <span className="relative shrink-0 font-mono text-sm tabular-nums text-foreground">
                    {roundUpHours(t.totalHours)}
                    <span className="text-muted-foreground">h</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );

  return (
    <Narrow className="flex flex-col gap-6">
      <PageHeader
        title="Leaderboard"
        subtitle={`${semester.label} · students shown as first name and last initial only.`}
      />

      <LeaderboardTabs students={studentsPanel} teachers={teachersPanel} />
    </Narrow>
  );
}
