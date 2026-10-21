"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDownIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { undoTriageDecisionAction, undoTriageFromAction } from "@/app/admin/actions";
import { KIND_META } from "@/components/admin/triage-deck-grid";
import { countRevertFrom, runRevert } from "@/components/admin/triage-revert";
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import { schoolTimeOf } from "@/lib/opportunities/schedule";
import type { TriageHistoryEntry } from "@/lib/types";

/**
 * Today's triage decisions, newest first, grouped by the deck session that
 * produced them. "Revert" undoes exactly that row; "Revert from here" undoes
 * that row and everything not-yet-undone after it, so it asks first.
 * Flat on purpose: hairline rules, no cards inside cards.
 */
export function TriageHistoryPanel({ initialHistory }: { initialHistory: TriageHistoryEntry[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [historyMounted, setHistoryMounted] = useState(false);
  const { pending, run } = useAdminAction();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [recentlyRevertedId, setRecentlyRevertedId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const contentId = useId();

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

  function revert(historyId: string, from: boolean) {
    if (pending) return;
    setBusyId(historyId);
    void run(() =>
      runRevert(() => (from ? undoTriageFromAction(historyId) : undoTriageDecisionAction(historyId)), {
        fallback: from ? "Couldn't revert those decisions." : "Couldn't revert that decision.",
        notify: toast,
        onDone: () => {
          setRecentlyRevertedId(historyId);
          router.refresh();
        },
      }),
    ).finally(() => setBusyId(null));
  }

  function toggleHistory() {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (open) {
      setOpen(false);
      if (reducedMotion) setHistoryMounted(false);
      return;
    }
    setHistoryMounted(true);
    if (reducedMotion) {
      setOpen(true);
    } else {
      requestAnimationFrame(() => setOpen(true));
    }
  }

  const confirmCount = confirmId ? countRevertFrom(initialHistory, confirmId) : 0;

  return (
    <div className="t-m34-triage-history border-t border-border">
      <button
        type="button"
        onClick={toggleHistory}
        aria-expanded={open}
        aria-controls={contentId}
        className="flex min-h-11 w-full items-center justify-between py-3 text-sm font-medium text-foreground"
      >
        <span>Today&apos;s decisions ({initialHistory.length})</span>
        <ChevronDownIcon aria-hidden className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {historyMounted ? (
        <div
          id={contentId}
          data-state={open ? "open" : "closed"}
          onTransitionEnd={(event) => {
            if (event.target === event.currentTarget && !open && event.propertyName === "opacity") setHistoryMounted(false);
          }}
          className="t-triage-history-content flex flex-col"
        >
          {sessions.map(([sessionId, entries]) => (
            <section key={sessionId} className="flex flex-col border-t border-border pt-3">
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Deck · {KIND_META[entries[0].kind]?.label ?? entries[0].kind}
              </h3>
              <ul className="flex flex-col divide-y divide-border">
                {entries.map((entry) => {
                  const done = Boolean(entry.revertedAt) || entry.id === recentlyRevertedId;
                  const busyHere = pending && busyId === entry.id;
                  return (
                    <li
                      key={entry.id}
                      className={cn(
                        "flex flex-col gap-2 py-3 text-sm transition-opacity duration-150 sm:flex-row sm:items-center sm:justify-between",
                        done && "opacity-50",
                      )}
                    >
                      <span className="min-w-0 text-foreground">
                        {entry.summary}
                        <span className="block text-xs text-muted-foreground">
                          {schoolTimeOf(entry.at)} · {entry.actor}
                          {done ? " · reverted" : ""}
                        </span>
                      </span>
                      {!done ? (
                        <span className="flex shrink-0 items-center gap-2">
                          <Button
                            variant="outline"
                            className="min-h-11 px-3"
                            disabled={pending}
                            loading={busyHere}
                            aria-busy={busyHere}
                            onClick={() => revert(entry.id, false)}
                          >
                            {!busyHere && <RotateCcwIcon aria-hidden className="size-3.5" />} Revert
                          </Button>
                          <Button
                            variant="ghost"
                            className="min-h-11 px-3"
                            disabled={pending}
                            onClick={() => setConfirmId(entry.id)}
                          >
                            Revert from here
                          </Button>
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : null}

      <Dialog open={confirmId !== null} onOpenChange={(next) => !next && setConfirmId(null)}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Revert {confirmCount === 1 ? "this decision" : `${confirmCount} decisions`}?</DialogTitle>
            <DialogDescription>
              This undoes this decision and every newer one that is still standing, and puts the cards back in the queue.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" className="min-h-11" />}>Keep them</DialogClose>
            <Button
              variant="destructive"
              className="min-h-11"
              onClick={() => {
                if (confirmId) revert(confirmId, true);
                setConfirmId(null);
              }}
            >
              Revert
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
