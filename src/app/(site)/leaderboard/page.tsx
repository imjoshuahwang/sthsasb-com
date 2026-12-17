import Link from "next/link";
import { Container } from "@/components/shell/container";
import {
  BoardTabs, ClassStandings, LeaderboardStats, OwnRankRow, StaffStats, TopEarners,
  type BoardSide,
} from "@/components/student/leaderboard-panel";
import { db, displayName } from "@/lib/data";
import { getCachedPublicLeaderboard } from "@/lib/data/public-cache";
import { getCachedRoster } from "@/lib/data/admin-cache";
import { getSession } from "@/lib/auth";
import { isStudentEmail } from "@/lib/students";
import { TableStandingsPanel } from "./table-standings";
import { ownRankFromBoard } from "@/lib/my-hours";
import { GRADE_LEVELS, GRADE_LABELS, type Leaderboard, type StudentSummary } from "@/lib/types";

/**
 * Two sides of one board: students by default, teachers behind `?side=teachers`.
 * The split is by email domain, so staff hours can never move a student ranking
 * or a class average — and students are never buried under the ~90% of logged
 * hours that belong to staff.
 *
 * Both sides render `First L.` only, so the teacher side leaks no more than the
 * student one. The admin breakdown below is gated on session.isStaff — any
 * signed-in staff or admin sees per-grade rosters, who has no grade on file, or
 * how many staff accounts there are. Password resets are the only thing that
 * stays admin-only; this is an ordinary admin-dashboard panel.
 */
export default async function LeaderboardPage(props: PageProps<"/leaderboard">) {
  const searchParams = await props.searchParams;
  const rawSide = searchParams.side;
  const requestedSide: BoardSide =
    (Array.isArray(rawSide) ? rawSide[0] : rawSide) === "teachers" ? "teachers" : "students";

  const leaderboardPromise = getCachedPublicLeaderboard();
  const tableStandingsPromise = db.getTableStandings();
  const session = await getSession();
  // Staff/admin only: students must never reach the teacher side, even by
  // typing ?side=teachers directly, so the side is re-derived from the
  // session instead of trusted from the query string.
  const canSeeTeachers = !!session?.isStaff;
  const side: BoardSide = canSeeTeachers ? requestedSide : "students";
  const isStaff = !!session?.isStaff;
  // Only staff need the roster (for the breakdown). A signed-in student finds
  // their own place from the cached board's earnerHours plus their own total,
  // one bounded read instead of the whole roster.
  const isStudent = !!session && isStudentEmail(session.email);
  const peoplePromise = isStaff ? getCachedRoster() : Promise.resolve([]);
  const ownTotalPromise = isStudent && session ? db.getStudentTotal(session.email) : Promise.resolve(0);
  const [leaderboard, people, ownTotal, tableStandings] = await Promise.all([leaderboardPromise, peoplePromise, ownTotalPromise, tableStandingsPromise]);

  const mine = isStudent ? ownRankFromBoard(leaderboard.earnerHours, ownTotal) : null;
  const inTop = !!mine && mine.rank <= leaderboard.top.length;

  return (
    <Container className="flex flex-col gap-10 py-10">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl">Leaderboard</h1>
        <BoardTabs side={side} canSeeTeachers={canSeeTeachers} />
      </div>

      {side === "students" ? (
        <>
          <LeaderboardStats leaderboard={leaderboard} />
          <TableStandingsPanel rows={tableStandings.rows} visible={tableStandings.leaderboardVisible} />

          <section className="flex flex-col gap-3">
            <h2 className="label text-muted-foreground">Class standings</h2>
            <ClassStandings leaderboard={leaderboard} />
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="label text-muted-foreground">Top students</h2>
            <TopEarners entries={leaderboard.top} />
            {mine && !inTop ? <OwnRankRow {...mine} /> : null}
          </section>
        </>
      ) : (
        <>
          <StaffStats leaderboard={leaderboard} />

          <section className="flex flex-col gap-3">
            <h2 className="label text-muted-foreground">Top teachers</h2>
            <TopEarners
              entries={leaderboard.staff.top}
              emptyLabel="No staff hours logged yet."
            />
            <p className="text-xs text-muted-foreground">
              Staff hours are tracked on their own board and never count toward class standings.
            </p>
          </section>
        </>
      )}

      {isStaff ? <AdminBreakdown people={people} leaderboard={leaderboard} /> : null}
    </Container>
  );
}

function AdminBreakdown({
  people,
  leaderboard,
}: {
  people: StudentSummary[];
  leaderboard: Leaderboard;
}) {
  const students = people.filter((p) => isStudentEmail(p.email));
  const byGrade = GRADE_LEVELS.map((grade) => ({
    grade,
    label: GRADE_LABELS[grade],
    roster: students
      .filter((s) => s.gradeLevel === grade)
      .sort((a, b) => b.totalHours - a.totalHours),
  }));
  const noGrade = students.filter((s) => s.gradeLevel === null);
  const zeroHours = students.filter((s) => s.totalHours === 0);

  return (
    <section className="flex flex-col gap-4 border-t border-border pt-6">
      <h2 className="label text-muted-foreground">Admin breakdown</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        {byGrade.map((g) => (
          <div key={g.grade} className="flex flex-col gap-1">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {g.label} ({g.roster.length})
            </p>
            {g.roster.length === 0 ? (
              <p className="text-sm text-muted-foreground">—</p>
            ) : (
              g.roster.map((s) => (
                <p key={s.email} className="flex justify-between text-sm">
                  {/* displayName, not s.name: one person, one rendering per page.
                      Printing the full name here put "Bryan Phipps" a few rows
                      under "Bryan P." and made one man read as two. Full names
                      live on /admin/hours. */}
                  <span className="text-foreground">{displayName(s.name)}</span>
                  <span className="text-muted-foreground">{s.totalHours}h</span>
                </p>
              ))
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1 text-sm">
        {noGrade.length > 0 ? (
          <p className="text-foreground">
            {noGrade.length} with no grade on file:{" "}
            <span className="text-muted-foreground">
              {noGrade.map((s) => displayName(s.name)).join(", ")}
            </span>{" "}
            <Link href="/admin/hours" className="text-primary hover:underline">
              set grades
            </Link>
          </p>
        ) : null}
        {zeroHours.length > 0 ? (
          <p className="text-muted-foreground">{zeroHours.length} signed up but no hours yet</p>
        ) : null}
        {leaderboard.staff.earnerCount > 0 ? (
          <p className="text-muted-foreground">
            {leaderboard.staff.earnerCount} staff{" "}
            {leaderboard.staff.earnerCount === 1 ? "account" : "accounts"} with hours, ranked on
            the Teachers side
          </p>
        ) : null}
        {leaderboard.excludedNonStudents > 0 ? (
          <p className="text-muted-foreground">
            {leaderboard.excludedNonStudents} non-student{" "}
            {leaderboard.excludedNonStudents === 1 ? "account" : "accounts"} excluded from student
            rankings
          </p>
        ) : null}
      </div>
    </section>
  );
}
