"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { setTableLeaderboardVisibleAction } from "./actions";

export function TableLeaderboardToggle({ visible }: { visible: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <label className="flex items-center gap-2 text-sm text-foreground">
      <input type="checkbox" className="checkbox checkbox-sm" checked={visible} disabled={pending}
        onChange={(event) => {
          const next = event.currentTarget.checked;
          startTransition(async () => {
            const result = await setTableLeaderboardVisibleAction(next);
            if (!result.ok) toast.error(result.error ?? "Couldn't update the table leaderboard.");
          });
        }} />
      Show tables leaderboard
    </label>
  );
}
