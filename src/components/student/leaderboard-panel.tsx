import { cn } from "@/lib/utils";
import type { Leaderboard } from "@/lib/types";

/** Two numbers Mr. Pham reads out loud. Display names only — never emails. */
export function LeaderboardStats({ leaderboard }: { leaderboard: Leaderboard }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Stat
        label="Top earner"
        value={leaderboard.topEarner ? `${leaderboard.topEarner.hours}h` : "—"}
        sub={leaderboard.topEarner?.displayName ?? "No hours yet"}
      />
      <Stat
        label="Class average"
        value={`${leaderboard.classAverage}h`}
        sub={leaderboard.topClass ? `Top class: ${leaderboard.topClass.label}` : ""}
      />
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-[11px] border border-border bg-card p-4 shadow-xs">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

/** Grade-level standings, best average first. */
export function ClassStandings({ leaderboard }: { leaderboard: Leaderboard }) {
  if (leaderboard.classStandings.length === 0) {
    return <p className="text-sm text-muted-foreground">No class hours yet.</p>;
  }
  return (
    <div className="overflow-hidden rounded-[11px] border border-border">
      {leaderboard.classStandings.map((c, i) => (
        <div
          key={c.grade}
          className={cn(
            "flex items-center justify-between gap-4 px-4 py-2.5",
            i !== leaderboard.classStandings.length - 1 && "border-b border-border",
            i === 0 && "bg-primary/5",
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
            <span className="text-sm text-foreground">{c.averageHours}h avg</span>
            <span className="text-xs text-muted-foreground">{c.totalHours}h total</span>
          </span>
        </div>
      ))}
    </div>
  );
}

export function TopEarners({ leaderboard }: { leaderboard: Leaderboard }) {
  if (leaderboard.top.length === 0) {
    return <p className="text-sm text-muted-foreground">No hours yet.</p>;
  }
  return (
    <ol className="overflow-hidden rounded-[11px] border border-border">
      {leaderboard.top.map((entry, i) => (
        <li
          key={`${entry.displayName}-${i}`}
          className={cn(
            "flex items-center justify-between px-4 py-2.5",
            i !== leaderboard.top.length - 1 && "border-b border-border",
          )}
        >
          <span className="flex items-baseline gap-2">
            <span className="w-4 text-xs text-muted-foreground">{i + 1}</span>
            <span className="text-sm text-foreground">{entry.displayName}</span>
          </span>
          <span className="text-sm text-muted-foreground">{entry.hours}h</span>
        </li>
      ))}
    </ol>
  );
}
