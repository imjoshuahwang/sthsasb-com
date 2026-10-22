"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import {
  approveAllHoursRequestsAction, resolveTriageCardAction, undoTriageBatchAction, undoTriageDecisionAction, undoTriageFromAction,
} from "@/app/admin/actions";
import { KIND_ORDER } from "@/components/admin/triage-deck-grid";
import { runRevert } from "@/components/admin/triage-revert";
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import type { TriageCard, TriageKind } from "@/lib/types";

export type Decision = "yes" | "no" | "remind_later" | "defer";
export type ExitAxis = "x" | "y";
export type ExitDirection = 1 | -1;
export type LeavingCard = { id: string; axis: ExitAxis; direction: ExitDirection; decision: Decision };

/** How long a committed card takes to fly off before it is spliced out. */
export const EXIT_MS = 360;

/** Keep client-only deferrals intact when a later Server Action response
 * reconciles the rest of the queue with authoritative data. */
export function applyDeferredOrder(cards: TriageCard[], deferredIds: string[]): TriageCard[] {
  if (deferredIds.length === 0) return cards;
  const deferred = new Map(cards.map((card) => [card.id, card]));
  const deferredSet = new Set(deferredIds);
  return [
    ...cards.filter((card) => !deferredSet.has(card.id)),
    ...deferredIds.flatMap((id) => {
      const card = deferred.get(id);
      return card ? [card] : [];
    }),
  ];
}

/**
 * The deck's queue: which cards are left, which kind is open, the optimistic
 * decide/commit flow with server reconciliation, deferral, and undo. No
 * pointer or keyboard knowledge lives here (see useCardGestures).
 */
export function useTriageQueue({
  initialCards,
  stackKind,
}: {
  initialCards: TriageCard[];
  stackKind: "triage" | "gatsby-suggestion";
}) {
  const [cards, setCards] = useState(initialCards);
  const [leaving, setLeaving] = useState<LeavingCard | null>(null);
  // The grid landing screen only applies to the real triage deck; the
  // gatsby-suggestion stack skips it.
  const [selectedKind, setSelectedKind] = useState<TriageKind | null>(null);
  const reduce = useReducedMotion();
  const { run } = useAdminAction();

  const inFlight = useRef(0);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const pendingCards = useRef<TriageCard[] | null>(null);
  const failedCards = useRef(new Map<string, TriageCard>());
  const deferredCardIds = useRef<string[]>([]);

  const flushReconciliation = useCallback(() => {
    if (inFlight.current > 0 || busy.current) return;
    const authoritative = pendingCards.current;
    const failed = [...failedCards.current.values()];
    if (!authoritative && failed.length === 0) return;

    pendingCards.current = null;
    failedCards.current.clear();
    setCards((current) => {
      const next = authoritative ? [...authoritative] : [...current];
      for (const card of failed) {
        if (!next.some((candidate) => candidate.id === card.id)) next.unshift(card);
      }
      return applyDeferredOrder(next, deferredCardIds.current);
    });
  }, []);

  const reconcileCards = useCallback(
    (next: TriageCard[]) => {
      pendingCards.current = next;
      flushReconciliation();
    },
    [flushReconciliation],
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (exitTimer.current) clearTimeout(exitTimer.current);
    };
  }, []);

  // A "deck session" is one continuous visit to a kind's deck; every card
  // decided in it shares this id, which is what "undo this deck" reverts.
  // Minted lazily inside an event handler (crypto.randomUUID() is impure).
  const sessionIdRef = useRef<string | null>(null);
  function currentSessionId(): string {
    if (!sessionIdRef.current) sessionIdRef.current = crypto.randomUUID();
    return sessionIdRef.current;
  }
  const sessionFirstHistoryIdRef = useRef<string | null>(null);
  // Mirrors "sessionFirstHistoryIdRef.current !== null" as state, because
  // refs can't be read during render.
  const [hasSessionHistory, setHasSessionHistory] = useState(false);

  function openKind(kind: TriageKind) {
    sessionIdRef.current = null;
    sessionFirstHistoryIdRef.current = null;
    setHasSessionHistory(false);
    setSelectedKind(kind);
  }
  const closeKind = useCallback(() => setSelectedKind(null), []);

  // Resyncs from the server (e.g. a revert made in the history timeline)
  // without clobbering a gesture the user is mid-way through.
  const prevInitialCardsRef = useRef(initialCards);
  useEffect(() => {
    if (prevInitialCardsRef.current === initialCards) return;
    prevInitialCardsRef.current = initialCards;
    reconcileCards(initialCards);
  }, [initialCards, reconcileCards]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(KIND_ORDER.map((k) => [k, 0])) as Record<TriageKind, number>;
    for (const card of cards) c[card.kind] += 1;
    return c;
  }, [cards]);

  const deckCards = useMemo(() => {
    if (stackKind !== "triage") return cards;
    if (!selectedKind) return [];
    return cards.filter((c) => c.kind === selectedKind);
  }, [cards, stackKind, selectedKind]);

  const top = deckCards[0] ?? null;
  const showGrid = stackKind === "triage" && !selectedKind;

  // Once a kind's deck empties, drop back to the grid after a beat so the
  // tile can play its exit instead of stranding the user on an empty card.
  useEffect(() => {
    if (stackKind !== "triage" || !selectedKind || top) return;
    const timer = setTimeout(() => setSelectedKind(null), 1100);
    return () => clearTimeout(timer);
  }, [stackKind, selectedKind, top]);

  // Re-see the single card just swiped (the toast's Undo action).
  const undoOne = useCallback(
    (historyId: string) => {
      void run(() =>
        runRevert(() => undoTriageDecisionAction(historyId), {
          fallback: "Couldn't undo that decision.",
          notify: toast,
          onDone: (data) => {
            if (mounted.current) reconcileCards(data.cards);
          },
        }),
      );
    },
    [run, reconcileCards],
  );

  // Re-see every card decided in this visit to this kind's deck.
  const undoDeck = useCallback(() => {
    const anchor = sessionFirstHistoryIdRef.current;
    if (!anchor) return;
    void run(() =>
      runRevert(() => undoTriageFromAction(anchor), {
        fallback: "Couldn't undo that deck.",
        notify: toast,
        onDone: (data) => {
          if (!mounted.current) return;
          reconcileCards(data.cards);
          if (sessionFirstHistoryIdRef.current === anchor) {
            sessionFirstHistoryIdRef.current = null;
            setHasSessionHistory(false);
          }
        },
      }),
    );
  }, [run, reconcileCards]);

  // One tap approves every pending hours request in the open deck (the
  // dialog already showed names and hours); one Undo reverts the whole batch.
  const [bulkBusy, setBulkBusy] = useState(false);
  const bulkCards = useMemo(
    () => (selectedKind === "hours_request" ? deckCards.filter((c) => c.kind === "hours_request") : []),
    [deckCards, selectedKind],
  );
  const undoBatch = useCallback(
    (historyIds: string[]) => {
      void run(() =>
        runRevert(() => undoTriageBatchAction(historyIds), {
          fallback: "Couldn't undo that batch.",
          notify: toast,
          onDone: (data) => {
            if (mounted.current) reconcileCards(data.cards);
          },
        }),
      );
    },
    [run, reconcileCards],
  );
  const approveAll = useCallback(async () => {
    if (bulkCards.length < 2 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const result = await approveAllHoursRequestsAction({
        cardIds: bulkCards.map((c) => c.id),
        batchId: crypto.randomUUID(),
      });
      if (!mounted.current) return;
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      reconcileCards(result.data.cards);
      const { historyIds } = result.data;
      toast.success(result.data.message, { action: { label: "Undo", onClick: () => undoBatch(historyIds) } });
    } catch {
      toast.error("Couldn't approve those requests.");
    } finally {
      if (mounted.current) setBulkBusy(false);
    }
  }, [bulkCards, bulkBusy, reconcileCards, undoBatch]);

  // Fires the optimistic server call and reconciles once it lands. Removal
  // of the decided card is handled by `commit`, timed to the exit animation.
  const decide = useCallback(
    (card: TriageCard, decision: "yes" | "no" | "remind_later") => {
      inFlight.current += 1;
      const sessionId = currentSessionId();

      void resolveTriageCardAction({ cardId: card.id, decision, kind: card.kind, sessionId })
        .then((result) => {
          inFlight.current -= 1;
          if (!mounted.current) return;
          if (!result.ok) {
            failedCards.current.set(card.id, card);
            toast.error(result.error);
            flushReconciliation();
            return;
          }
          pendingCards.current = result.data.cards;
          const historyId = result.data.historyId;
          if (historyId) {
            // A response from a deck the user already left must not wire that
            // old deck's anchor into the newly opened deck's Undo button.
            if (sessionIdRef.current === sessionId && !sessionFirstHistoryIdRef.current) {
              sessionFirstHistoryIdRef.current = historyId;
              setHasSessionHistory(true);
            }
            toast.success(result.data.message, { action: { label: "Undo", onClick: () => undoOne(historyId) } });
          } else {
            toast.success(result.data.message);
          }
          // Earlier action snapshots are incomplete; reconcile once all land.
          flushReconciliation();
        })
        .catch(() => {
          inFlight.current -= 1;
          if (!mounted.current) return;
          failedCards.current.set(card.id, card);
          toast.error("Couldn't record that decision.");
          flushReconciliation();
        });
    },
    [flushReconciliation, undoOne],
  );

  /** `onSettled` runs once the card is gone, so the caller can reset its drag. */
  const commit = useCallback(
    (decision: Decision, onSettled?: () => void) => {
      if (!top || busy.current) return;
      const card = top;
      const axis: ExitAxis = decision === "yes" || decision === "no" ? "x" : "y";
      // yes -> right (+x), no -> left (-x), remind_later -> up (-y), defer -> down (+y)
      const direction: ExitDirection =
        decision === "yes" ? 1 : decision === "no" ? -1 : decision === "remind_later" ? -1 : 1;
      busy.current = true;

      if (decision === "defer") {
        deferredCardIds.current = [...deferredCardIds.current.filter((id) => id !== card.id), card.id];
      } else {
        deferredCardIds.current = deferredCardIds.current.filter((id) => id !== card.id);
      }

      const splice = () => {
        setCards((prev) => {
          const rest = prev.filter((c) => c.id !== card.id);
          return decision === "defer" ? [...rest, card] : rest;
        });
        onSettled?.();
      };

      if (reduce) {
        // No forced motion: remove/reorder instantly.
        splice();
        busy.current = false;
      } else {
        // Let the card visibly fly off before it is spliced out.
        setLeaving({ id: card.id, axis, direction, decision });
        exitTimer.current = setTimeout(() => {
          exitTimer.current = null;
          splice();
          setLeaving(null);
          busy.current = false;
          flushReconciliation();
        }, EXIT_MS);
      }

      if (decision === "yes" || decision === "no" || decision === "remind_later") {
        decide(card, decision);
      } else {
        // "defer" never reaches the server: a same-session reorder only.
        flushReconciliation();
      }
    },
    [top, decide, reduce, flushReconciliation],
  );

  return {
    counts,
    deckCards,
    top,
    leaving,
    showGrid,
    selectedKind,
    hasSessionHistory,
    reduce,
    openKind,
    closeKind,
    undoDeck,
    commit,
    bulkCards,
    bulkBusy,
    approveAll,
  };
}
