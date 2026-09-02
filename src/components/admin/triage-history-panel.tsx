"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDownIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { undoTriageDecisionAction, undoTriageFromAction } from "@/app/admin/actions";
import { KIND_META } from "@/components/admin/triage-deck-grid";
import { schoolTimeOf } from "@/lib/opportunities/schedule";
import type { TriageHistoryEntry } from "@/lib/types";

/**
 * Today's triage decisions, newest first, grouped by the deck session that
 * produced them. "Revert" undoes exactly that row; "Revert from here" undoes
 * that row and everything not-yet-undone after it — the same primitive
 * covers "undo this whole deck" (pick that deck's oldest row) and "roll the
 * whole day back to this point" (pick any row).
 */
export function TriageHistoryPanel({ initialHistory }: { initialHistory: TriageHistoryEntry[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  const sessions = useMemo(() => {
    const bySession = new Map<string, TriageHistoryEntry[]>();
    for (const entry of initialHistory) {
      const list = bySession.get(entry.sessionId) ?? [];
      list.push(entry);
      bySession.set(entry.sessionId, list);
    }
    return [...bySession.entries()];
  }, [initialHistory]);

  if (initialHistory.length === 0) return null;

  function revertOne(historyId: string) {
    setBusyId(historyId);
    startTransition(async () => {
      const result = await undoTriageDecisionAction(historyId);
      setBusyId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.data.message);
      router.refresh();
    });
  }

  function revertFrom(historyId: string) {
    setBusyId(historyId);
    startTransition(async () => {
      const result = await undoTriageFromAction(historyId);
      setBusyId(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.data.message);
      router.refresh();
    });
  }

  return (
    <div className="rounded-xl border border-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-foreground"
      >
        <span>Today&apos;s decisions ({initialHistory.length})</span>
        <ChevronDownIcon className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="flex flex-col divide-y divide-border border-t border-border">
          {sessions.map(([sessionId, entries]) => (
            <div key={sessionId} className="flex flex-col gap-2 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Deck · {KIND_META[entries[0].kind]?.label ?? entries[0].kind}
              </p>
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm",
                    entry.revertedAt ? "opacity-50" : "hover:bg-muted/40",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate text-foreground">
                    {entry.summary}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {schoolTimeOf(entry.at)} · {entry.actor}
                      {entry.revertedAt ? " · reverted" : ""}
                    </span>
                  </span>
                  {!entry.revertedAt ? (
                    <span className="flex shrink-0 items-center gap-1">
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={pending && busyId === entry.id}
                        onClick={() => revertOne(entry.id)}
                      >
                        <RotateCcwIcon className="size-3" /> Revert
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={pending && busyId === entry.id}
                        onClick={() => revertFrom(entry.id)}
                      >
                        Revert from here
                      </Button>
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
