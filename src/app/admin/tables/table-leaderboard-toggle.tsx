"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { setTableLeaderboardVisibleAction } from "./actions";

export function TableLeaderboardToggle({ visible }: { visible: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <label className="flex items-center gap-2 text-sm text-foreground">
      <Checkbox checked={visible} disabled={pending}
        onCheckedChange={(next) => {
          startTransition(async () => {
            const result = await setTableLeaderboardVisibleAction(next);
            if (!result.ok) toast.error(result.error ?? "Couldn't update the table leaderboard.");
          });
        }} />
      Show tables leaderboard
    </label>
  );
}
