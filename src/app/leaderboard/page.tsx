import { Narrow, PageHeader } from "@/components/shell/page-header";
import { StatTile } from "@/components/shell/stat-tile";
import { EmptyState } from "@/components/shell/empty-state";
import { GroupStandings, type GroupRow } from "@/components/leaderboard/group-standings";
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

  return (
    <Narrow className="flex flex-col gap-6">
      <PageHeader
        title="Leaderboard"
        subtitle={`${semester.label} · first name and last initial only, never full names or emails.`}
      />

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
    </Narrow>
  );
}
