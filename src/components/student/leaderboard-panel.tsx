import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Leaderboard } from "@/lib/types";

export interface LeaderboardPanelProps {
  leaderboard: Leaderboard;
  /** e.g. "Fall 2026" — leaderboard is always scoped to one semester, hours don't carry over. */
  semesterLabel: string;
}

/** Slim leaderboard panel for the opportunity board. Display names only — never emails. */
export function LeaderboardPanel({ leaderboard, semesterLabel }: LeaderboardPanelProps) {
  const hasData = leaderboard.top.length > 0;

  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader>
        <CardTitle className="text-sm">Leaderboard</CardTitle>
        <p className="text-xs text-muted-foreground">{semesterLabel}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {hasData ? (
          <>
            <div>
              <p className="text-xs text-muted-foreground">Top earner</p>
              <p className="mt-0.5 font-medium text-foreground">
                {leaderboard.topEarner
                  ? `${leaderboard.topEarner.displayName} — ${leaderboard.topEarner.hours}h`
                  : "No hours logged yet"}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Class average</p>
              <p className="mt-0.5 font-medium tabular-nums text-foreground">{leaderboard.classAverage}h</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Top 5</p>
              <ol className="mt-1.5 flex flex-col gap-1.5">
                {leaderboard.top.map((entry, i) => (
                  <li key={`${entry.displayName}-${i}`} className="flex items-center justify-between">
                    <span className="text-foreground">
                      {i + 1}. {entry.displayName}
                    </span>
                    <span className="tabular-nums text-muted-foreground">{entry.hours}h</span>
                  </li>
                ))}
              </ol>
            </div>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            No hours logged yet this semester — sign up for a shift to get on the board.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
