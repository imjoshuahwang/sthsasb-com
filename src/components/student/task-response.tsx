"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { respondToTaskAction } from "@/components/student/actions";

/**
 * Accept / pass on a delegated task. Two buttons, no dialog: the entire point
 * of delegating through the site rather than a group chat is that saying yes
 * costs one tap, so Mr. Pham finds out before the day of instead of during it.
 */
export function TaskResponse({ taskId }: { taskId: string }) {
  const [pending, startTransition] = useTransition();

  function respond(accept: boolean) {
    startTransition(async () => {
      const res = await respondToTaskAction(taskId, accept);
      if (!res.ok) toast.error(res.error);
      else toast.success(accept ? "You're on it." : "Passed — Mr. Pham will reassign it.");
    });
  }

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        disabled={pending}
        onClick={() => respond(true)}
        className="flex items-center gap-1 rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-medium text-background transition-opacity disabled:opacity-50"
      >
        <Check className="size-3.5" /> I&apos;ll do it
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => respond(false)}
        className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted disabled:opacity-50"
      >
        <X className="size-3.5" /> Can&apos;t
      </button>
    </div>
  );
}
