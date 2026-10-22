import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatHoursNumber } from "@/components/cards/bonus-badge";
import { standingsAreRepresentative } from "@/lib/data/derive";
import type { Leaderboard } from "@/lib/types";

/** The two populations the board is split into. Students first — this is a
 *  student site, and the teacher side exists so teachers stop outranking them. */
export type BoardSide = "students" | "teachers";

// Everything here stays a server component on purpose: these props carry
// admin-only numbers (staff headcount, excluded accounts) that must never be
// serialised into the HTML a signed-out visitor receives.

export function BoardTabs({
  side,
  canSeeTeachers,
}: {
  side: BoardSide;
  /** Staff and admins only. Students never get a Teachers tab: it would
   *  otherwise put staff/teacher names and hours one click away from any
   *  signed-in student on this student-facing route. */
  canSeeTeachers: boolean;
}) {
  const tabs: { side: BoardSide; label: string }[] = canSeeTeachers
    ? [
        { side: "students", label: "Students" },
        { side: "teachers", label: "Teachers" },
      ]
    : [{ side: "students", label: "Students" }];
  if (tabs.length < 2) return null;
  return (
    <div
      role="tablist"
      aria-label="Leaderboard side"
      className="flex w-fit items-center gap-6 border-b border-border"
    >
      {tabs.map((t) => (
        <Link
          key={t.side}
          href={t.side === "students" ? "/leaderboard" : "/leaderboard?side=teachers"}
          role="tab"
          aria-selected={side === t.side}
          className={cn(
            "label -mb-px border-b-2 pb-2 transition-colors",
            side === t.side
              ? "border-foreground text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}

/** Two numbers the ASB advisor reads out loud. Display names only — never emails. */
export function LeaderboardStats({ leaderboard }: { leaderboard: Leaderboard }) {
  // "Top class" is only a fact when most of the roster has a grade on file.
  // With 7 of 84 graded it is a sample of seven, so say nothing rather than
  // crown a class on it.
  const topClass = standingsAreRepresentative(leaderboard) && leaderboard.topClass
    ? `Top class: ${leaderboard.topClass.label}`
    : "Top class: needs grades on file";
  return (
    <div className="grid grid-cols-2 gap-6 border-b border-border pb-6">
      <Stat
        label="Top student"
        value={leaderboard.topEarner ? `${formatHoursNumber(leaderboard.topEarner.hours)}h` : "—"}
        sub={leaderboard.topEarner?.displayName ?? "No hours yet"}
      />
      <Stat label="Class average" value={`${formatHoursNumber(leaderboard.classAverage)}h`} sub={topClass} />
    </div>
  );
}

/** Same two tiles for the teacher side, off the staff board's own totals. */
export function StaffStats({ leaderboard }: { leaderboard: Leaderboard }) {
  const { staff } = leaderboard;
  return (
    <div className="grid grid-cols-2 gap-6 border-b border-border pb-6">
      <Stat
        label="Top teacher"
        value={staff.topEarner ? `${formatHoursNumber(staff.topEarner.hours)}h` : "—"}
        sub={staff.topEarner?.displayName ?? "No hours yet"}
      />
      <Stat
        label="Staff average"
        value={`${formatHoursNumber(staff.averageHours)}h`}
        sub="Ranked separately from students"
      />
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div>
      <p className="label text-muted-foreground">{label}</p>
      <p className="t-number-in mt-1 text-3xl font-light tracking-tight text-foreground">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

/** Grade-level standings, best average first. */
export function ClassStandings({ leaderboard }: { leaderboard: Leaderboard }) {
  const { gradedStudents, studentCount } = leaderboard;
  if (leaderboard.classStandings.length === 0) {
    return <p className="text-sm text-muted-foreground">No class hours yet.</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="border-y border-border">
        {leaderboard.classStandings.map((c, i) => (
          <div
            key={c.grade}
            className={cn(
              "flex items-center justify-between gap-4 py-2.5",
              i !== leaderboard.classStandings.length - 1 && "border-b border-border",
            )}
          >
            <span className="flex items-baseline gap-2">
              <span className="w-4 text-xs text-muted-foreground">{i + 1}</span>
              <span className="text-sm font-medium text-foreground">{c.label}</span>
              <span className="text-xs text-muted-foreground">
                {c.studentCount} {c.studentCount === 1 ? "student" : "students"}
              </span>
            </span>
            <span className="flex items-baseline gap-3">
              <span className="text-sm text-foreground">{formatHoursNumber(c.averageHours)}h avg</span>
              <span className="text-xs text-muted-foreground">{formatHoursNumber(c.totalHours)}h total</span>
            </span>
          </div>
        ))}
      </div>
      {standingsAreRepresentative(leaderboard) ? null : (
        // Honest degradation: the standings are computed off whoever has a
        // grade, and right now that is a small minority of the roster. Say the
        // fraction out loud instead of letting it read as a school-wide race.
        <p className="text-xs text-muted-foreground">
          Provisional — only {gradedStudents} of {studentCount} students have a grade level on
          file, so these standings cover a fraction of the school.
        </p>
      )}
    </div>
  );
}

export function TopEarners({
  entries,
  emptyLabel = "No hours yet.",
}: {
  entries: { displayName: string; hours: number }[];
  emptyLabel?: string;
}) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  }
  return (
    <ol className="border-y border-border">
      {entries.map((entry, i) => (
        <li
          key={`${entry.displayName}-${i}`}
          className={cn(
            "flex items-center justify-between py-2.5",
            i !== entries.length - 1 && "border-b border-border",
          )}
        >
          <span className="flex items-baseline gap-2">
            <span className="w-4 text-xs text-muted-foreground">{i + 1}</span>
            <span className="text-sm text-foreground">{entry.displayName}</span>
          </span>
          <span className="text-sm text-muted-foreground">{formatHoursNumber(entry.hours)}h</span>
        </li>
      ))}
    </ol>
  );
}

/** The signed-in student's own row, shown whether or not they made the top list. */
export function OwnRankRow({ rank, hours, of }: { rank: number; hours: number; of: number }) {
  return (
    <p className="flex items-center justify-between border-b border-border py-2.5 text-sm">
      <span className="flex items-baseline gap-2">
        <span className="w-4 text-xs text-muted-foreground">{rank}</span>
        <span className="font-medium text-foreground">You</span>
        <span className="text-xs text-muted-foreground">of {of}</span>
      </span>
      <span className="text-foreground">{formatHoursNumber(hours)}h</span>
    </p>
  );
}
