"use client";

import { Button } from "@/components/ui/button";
import { useLocalStorageFlag } from "@/lib/hooks/use-local-storage-flag";
import { useReducedMotion } from "@/lib/use-reduced-motion";

export const GOAL_SEEN_KEY = "gatsby:goal-celebration-seen";

/** A quiet card, once per device, when the total reaches the hours goal.
 *  The seen flag defaults to true on the server so nothing flashes on
 *  hydration for a student who already saw it. */
export function GoalCelebration({ total, goal }: { total: number; goal: number }) {
  const [seen, setSeen] = useLocalStorageFlag(GOAL_SEEN_KEY, true);
  const reduced = useReducedMotion();
  if (seen || goal <= 0 || total < goal) return null;
  return (
    <div
      role="status"
      data-motion={reduced ? "reduced" : "full"}
      className={`flex items-center justify-between gap-4 rounded-sm border border-border bg-card p-4${reduced ? "" : " motion-reveal"}`}
    >
      <div className="min-w-0">
        <p className="text-base text-foreground">Goal reached</p>
        <p className="text-sm text-muted-foreground">You hit {goal} hours. Nice work.</p>
      </div>
      <Button variant="outline" onClick={() => setSeen(true)}>
        Close
      </Button>
    </div>
  );
}
