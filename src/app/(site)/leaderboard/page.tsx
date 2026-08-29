import Link from "next/link";
import { Container } from "@/components/shell/container";
import {
  ClassStandings, LeaderboardStats, TopEarners,
} from "@/components/student/leaderboard-panel";
import { db, displayName } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { isStudentEmail } from "@/lib/students";
import { GRADE_LEVELS, GRADE_LABELS, type Leaderboard, type StudentSummary } from "@/lib/types";

/**
 * Public leaderboard: students only, grouped strictly by grade level.
 * The admin breakdown below is gated on session.isAdmin — Mr. Pham is the
 * only person who sees per-grade rosters, who has no grade on file, or how
 * many staff accounts were excluded.
 */
export default async function LeaderboardPage() {
  const [leaderboard, session] = await Promise.all([db.leaderboard(), getSession()]);
  const isAdmin = !!session?.isAdmin;
  const people = isAdmin ? await db.listStudents() : [];

  return (
    <Container className="flex flex-col gap-8 py-8">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Leaderboard</h1>

      <LeaderboardStats leaderboard={leaderboard} />

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Class standings</h2>
        <ClassStandings leaderboard={leaderboard} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Top earners</h2>
        <TopEarners leaderboard={leaderboard} />
      </section>

      {isAdmin ? <AdminBreakdown people={people} leaderboard={leaderboard} /> : null}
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
    <section className="flex flex-col gap-4 rounded-[11px] border border-dashed border-border p-4">
      <h2 className="text-sm font-medium text-foreground">Admin breakdown</h2>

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
                  <span className="text-foreground">{s.name}</span>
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
        {leaderboard.excludedNonStudents > 0 ? (
          <p className="text-muted-foreground">
            {leaderboard.excludedNonStudents} non-student{" "}
            {leaderboard.excludedNonStudents === 1 ? "account" : "accounts"} excluded from rankings
          </p>
        ) : null}
      </div>
    </section>
  );
}
