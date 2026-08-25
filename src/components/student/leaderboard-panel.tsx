import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Leaderboard } from "@/lib/types";

/** Slim leaderboard panel for the opportunity board. Display names only — never emails. */
export function LeaderboardPanel({ leaderboard }: { leaderboard: Leaderboard }) {
  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader>
        <CardTitle className="text-sm">Leaderboard</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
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
          <p className="mt-0.5 font-medium text-foreground">{leaderboard.classAverage}h</p>
        </div>
        {leaderboard.top.length > 0 ? (
          <div>
            <p className="text-xs text-muted-foreground">Top 5</p>
            <ol className="mt-1.5 flex flex-col gap-1.5">
              {leaderboard.top.map((entry, i) => (
                <li key={`${entry.displayName}-${i}`} className="flex items-center justify-between">
                  <span className="text-foreground">
                    {i + 1}. {entry.displayName}
                  </span>
                  <span className="text-muted-foreground">{entry.hours}h</span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
