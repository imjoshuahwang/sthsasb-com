"use client";

import { useId, useMemo, useRef, useState, useTransition } from "react";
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
  const [historyMounted, setHistoryMounted] = useState(false);
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [recentlyRevertedId, setRecentlyRevertedId] = useState<string | null>(null);
  const busy = useRef(false);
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

  function revertOne(historyId: string) {
    if (busy.current) return;
    busy.current = true;
    setBusyId(historyId);
    startTransition(async () => {
      try {
        const result = await undoTriageDecisionAction(historyId);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setRecentlyRevertedId(historyId);
        toast.success(result.data.message);
        router.refresh();
      } catch {
        toast.error("Couldn't revert that decision.");
      } finally {
        busy.current = false;
        setBusyId(null);
      }
    });
  }

  function revertFrom(historyId: string) {
    if (busy.current) return;
    busy.current = true;
    setBusyId(historyId);
    startTransition(async () => {
      try {
        const result = await undoTriageFromAction(historyId);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setRecentlyRevertedId(historyId);
        toast.success(result.data.message);
        router.refresh();
      } catch {
        toast.error("Couldn't revert those decisions.");
      } finally {
        busy.current = false;
        setBusyId(null);
      }
    });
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

  return (
    <div className="t-m34-triage-history rounded-xl border border-border">
      <button
        type="button"
        onClick={toggleHistory}
        aria-expanded={open}
        aria-controls={contentId}
        className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-foreground"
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
          className="t-triage-history-content flex flex-col divide-y divide-border border-t border-border"
        >
          {sessions.map(([sessionId, entries]) => (
            <div key={sessionId} className="flex flex-col gap-2 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Deck · {KIND_META[entries[0].kind]?.label ?? entries[0].kind}
              </p>
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm transition-opacity duration-150",
                    entry.revertedAt || entry.id === recentlyRevertedId ? "opacity-50" : "hover:bg-muted/40",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate text-foreground">
                    {entry.summary}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {schoolTimeOf(entry.at)} · {entry.actor}
                      {entry.revertedAt || entry.id === recentlyRevertedId ? " · reverted" : ""}
                    </span>
                  </span>
                  {!entry.revertedAt && entry.id !== recentlyRevertedId ? (
                    <span className="flex shrink-0 items-center gap-1">
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={pending}
                        loading={pending && busyId === entry.id}
                        aria-busy={pending && busyId === entry.id}
                        onClick={() => revertOne(entry.id)}
                      >
                        {!(pending && busyId === entry.id) && <RotateCcwIcon aria-hidden className="size-3" />} Revert
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={pending}
                        loading={pending && busyId === entry.id}
                        aria-busy={pending && busyId === entry.id}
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
