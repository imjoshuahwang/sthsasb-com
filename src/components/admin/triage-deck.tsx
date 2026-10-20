"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, CheckIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { EASE_OUT_CSS } from "@/lib/ease";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import { resolveTriageCardAction, undoTriageDecisionAction, undoTriageFromAction } from "@/app/admin/actions";
import { DEMO_TRIAGE_CARDS, useDemoMode } from "@/components/admin/admin-experience";
import { KIND_META, KIND_ORDER, TriageDeckGrid } from "@/components/admin/triage-deck-grid";
import type { TriageCard, TriageKind } from "@/lib/types";

export type Decision = "yes" | "no" | "remind_later" | "defer";
type TriageShortcutContext = {
  focusedCard: boolean;
  isButton?: boolean;
  isDialog?: boolean;
  isTextEntry?: boolean;
  isComposing?: boolean;
  repeat?: boolean;
  hasModifier?: boolean;
};

/** Restrict decision keys to the focused card; explicit controls retain their
 * native keyboard behavior and never become shortcut targets. */
export function triageFocusTarget(hasTopCard: boolean, showGrid: boolean): "card" | "empty" | null {
  if (hasTopCard) return "card";
  return showGrid ? null : "empty";
}

export function isTriageCardInteractive(isTop: boolean, isLeaving: boolean): boolean {
  return isTop && !isLeaving;
}

export function triageShortcutDecision(key: string, context: TriageShortcutContext): Decision | null {
  if (
    !context.focusedCard ||
    context.isButton ||
    context.isDialog ||
    context.isTextEntry ||
    context.isComposing ||
    context.repeat ||
    context.hasModifier
  ) {
    return null;
  }
  if (key === "ArrowRight") return "yes";
  if (key === "ArrowLeft") return "no";
  if (key === "ArrowUp") return "remind_later";
  if (key === "ArrowDown") return "defer";
  if (key === "Enter" || key === " ") return "yes";
  return null;
}
type ExitAxis = "x" | "y";
type ExitDirection = 1 | -1;
type LeavingCard = { id: string; axis: ExitAxis; direction: ExitDirection; decision: Decision };

/**
 * RGB triples for the post-decision/mid-drag glow — deliberately a *very
 * subtle* tint (alpha stays in the 0.10-0.15 range, see glowAlpha below) so
 * it reads as a hint of color, not a flash. Right/left map to the deck's two
 * server-resolved decisions (present, no-show); up/down map to the two
 * non-terminal ones — snooze the card (server-side, resurfaces tomorrow) or
 * defer it to the back of today's queue (client-only reorder, never touches
 * the server).
 */
const FLASH_GLOW: Record<Decision, string> = {
  yes: "34,197,94", // green
  no: "239,68,68", // red
  remind_later: "234,179,8", // amber
  defer: "59,130,246", // blue
};

// A two-finger trackpad flick arrives as a burst of wheel events with deltaX;
// this is how much horizontal travel counts as a committed swipe.
const SWIPE_COMMIT_PX = 110;
// A flick's momentum keeps firing wheel events after the gesture is over, so
// the accumulator resets once the stream goes quiet.
const SWIPE_IDLE_MS = 140;
// Trackpad deltaX arrives in raw pixel-ish units that feel twitchy applied
// 1:1 — scaling it down before accumulating is what makes a flick track like
// a controlled drag instead of snapping straight to committed.
const WHEEL_DAMPING = 0.6;
const WHEEL_CLAMP_PX = 120;

// How long a committed card takes to fly off before it's actually spliced
// out of the queue. Kept in lockstep with the stack's own transition so the
// exit reads as part of the same gesture, not a separate step.
const EXIT_MS = 360;
const EXIT_TRAVEL_PX = 420;
const EXIT_ROTATE_DEG = 20;

// Peek-stack geometry: how far back (and how faded/scaled) each card behind
// the top one sits, so the queue reads as a visible stack at a glance.
const STACK_Y_STEP = 14;
const STACK_SCALE_STEP = 0.05;
function stackOpacity(depth: number) {
  if (depth <= 0) return 1;
  if (depth === 1) return 0.85;
  return 0.55;
}

/** Keep client-only deferrals intact when a later Server Action response
 * reconciles the rest of the queue with authoritative data. */
function applyDeferredOrder(cards: TriageCard[], deferredIds: string[]): TriageCard[] {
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

export function TriageDeck({
  initialCards,
  stackKind = "triage",
  clubDuplicateHints = [],
}: {
  initialCards: TriageCard[];
  stackKind?: "triage" | "gatsby-suggestion";
  /** One-line hints ("X" looks similar to "Y") surfaced on club_review cards. */
  clubDuplicateHints?: string[];
}) {
  const { enabled: demoMode } = useDemoMode();
  const isDemoDeck = demoMode && stackKind === "triage";
  return (
    <TriageDeckContent
      key={isDemoDeck ? "demo" : "live"}
      initialCards={isDemoDeck ? DEMO_TRIAGE_CARDS : initialCards}
      stackKind={stackKind}
      clubDuplicateHints={clubDuplicateHints}
      isDemoDeck={isDemoDeck}
    />
  );
}

function TriageDeckContent({
  initialCards,
  stackKind = "triage",
  clubDuplicateHints = [],
  isDemoDeck,
}: {
  initialCards: TriageCard[];
  stackKind?: "triage" | "gatsby-suggestion";
  clubDuplicateHints?: string[];
  isDemoDeck: boolean;
}) {
  const [cards, setCards] = useState(initialCards);
  const [dragX, setDragX] = useState(0);
  const [dragY, setDragY] = useState(0);
  // Gates the CSS transition on the top card: off mid-drag (the card must
  // track the pointer 1:1, with zero lag), on for everything else (the
  // snap-back-to-origin after a drag that didn't clear the threshold, and
  // the fly-off-and-fade once a decision commits). framer-motion's `drag`
  // used to give both of these for free; plain pointer events give up the
  // gesture recognition but the actual threshold/decision math below was
  // already framer-motion-agnostic.
  const [isDragging, setIsDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number } | null>(null);
  // The browser still synthesizes a `click` on pointerup even after a real
  // drag (setPointerCapture makes the captured element the click target
  // regardless of where the pointer physically ends up) — framer-motion
  // suppressed that internally; this ref replicates it. Anything past a
  // few px of movement counts as "this was a drag, not a tap" and the
  // click handler skips committing.
  const dragMoved = useRef(false);
  const [leaving, setLeaving] = useState<LeavingCard | null>(null);
  // The grid landing screen only applies to the real triage deck — the
  // gatsby-suggestion stack (a flat list of feature ideas, not kind-sorted
  // triage) skips it and goes straight to the flat deck like before.
  const [selectedKind, setSelectedKind] = useState<TriageKind | null>(null);
  const reduce = useReducedMotion();

  const inFlight = useRef(0);
  const wheelAcc = useRef(0);
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const pendingCards = useRef<TriageCard[] | null>(null);
  const failedCards = useRef(new Map<string, TriageCard>());
  const deferredCardIds = useRef<string[]>([]);
  const activeCardRef = useRef<HTMLDivElement>(null);
  const emptyStateRef = useRef<HTMLDivElement>(null);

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
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      if (exitTimer.current) clearTimeout(exitTimer.current);
    };
  }, []);

  // A "deck session" is one continuous visit to a kind's deck — every card
  // decided in it shares this id, which is what "undo the deck I just did"
  // reverts in one shot. Minted lazily inside an event handler (never during
  // render — crypto.randomUUID() is impure) the first time it's needed, and
  // cleared by openKind below whenever a new deck is entered so the next
  // card decided mints a fresh one.
  const sessionIdRef = useRef<string | null>(null);
  function currentSessionId(): string {
    if (!sessionIdRef.current) sessionIdRef.current = crypto.randomUUID();
    return sessionIdRef.current;
  }
  const sessionFirstHistoryIdRef = useRef<string | null>(null);
  // Mirrors "sessionFirstHistoryIdRef.current !== null" as real state — refs
  // can't be read during render, so the "Undo this deck" button's visibility
  // needs its own setState, always called from an event handler (never an
  // effect) right alongside the ref mutation.
  const [hasSessionHistory, setHasSessionHistory] = useState(false);

  // Wraps setSelectedKind so opening a kind's deck always starts a fresh session.
  function openKind(kind: TriageKind) {
    sessionIdRef.current = null;
    sessionFirstHistoryIdRef.current = null;
    setHasSessionHistory(false);
    setSelectedKind(kind);
  }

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

  // Once a kind's deck empties out, drop back to the grid so the tile can
  // play its exit animation instead of leaving the user stuck on an
  // empty-state card for a kind whose count is now 0.
  useEffect(() => {
    if (stackKind !== "triage" || !selectedKind || top) return;
    const timer = setTimeout(() => setSelectedKind(null), 1100);
    return () => clearTimeout(timer);
  }, [stackKind, selectedKind, top]);

  // Re-see the single card just swiped — the toast's own Undo action, and
  // also what "the last one" wires up to from anywhere else.
  const undoOne = useCallback((historyId: string) => {
    void undoTriageDecisionAction(historyId)
      .then((result) => {
        if (!mounted.current) return;
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        reconcileCards(result.data.cards);
        toast.success("Card is back in the queue.");
      })
      .catch(() => {
        if (mounted.current) toast.error("Couldn't undo that decision.");
      });
  }, [reconcileCards]);

  // Re-see the whole deck just swiped — every card decided in this visit to
  // this kind's deck, reverted at once.
  const undoDeck = useCallback(() => {
    const anchor = sessionFirstHistoryIdRef.current;
    if (!anchor) return;
    void undoTriageFromAction(anchor)
      .then((result) => {
        if (!mounted.current) return;
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        reconcileCards(result.data.cards);
        if (sessionFirstHistoryIdRef.current === anchor) {
          sessionFirstHistoryIdRef.current = null;
          setHasSessionHistory(false);
        }
        toast.success(result.data.message);
      })
      .catch(() => {
        if (mounted.current) toast.error("Couldn't undo that deck.");
      });
  }, [reconcileCards]);

  // Fires the optimistic server call and reconciles the queue once it
  // lands. Removal of the decided card from `cards` is handled separately
  // by `commit`, timed to the exit animation rather than the network.
  const decide = useCallback((card: TriageCard, decision: "yes" | "no" | "remind_later") => {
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
        // Reconcile only once every queued action and the current exit
        // animation have landed. Earlier action snapshots are incomplete.
        flushReconciliation();
      })
      .catch(() => {
        inFlight.current -= 1;
        if (!mounted.current) return;
        failedCards.current.set(card.id, card);
        toast.error("Couldn't record that decision.");
        flushReconciliation();
      });
  }, [flushReconciliation, undoOne]);

  const commit = useCallback(
    (decision: Decision) => {
      if (!top || busy.current) return;
      const card = top;
      const axis: ExitAxis = decision === "yes" || decision === "no" ? "x" : "y";
      // yes -> right (+x), no -> left (-x), remind_later -> up (-y), defer -> down (+y)
      const direction: ExitDirection =
        decision === "yes" ? 1 : decision === "no" ? -1 : decision === "remind_later" ? -1 : 1;
      busy.current = true;

      if (decision === "defer") {
        deferredCardIds.current = [
          ...deferredCardIds.current.filter((id) => id !== card.id),
          card.id,
        ];
      } else {
        deferredCardIds.current = deferredCardIds.current.filter((id) => id !== card.id);
      }

      if (reduce) {
        // No forced motion: remove/reorder instantly, same as before.
        if (decision === "defer") {
          setCards((prev) => {
            const rest = prev.filter((c) => c.id !== card.id);
            return [...rest, card];
          });
        } else {
          setCards((prev) => prev.filter((c) => c.id !== card.id));
        }
        setDragX(0);
        setDragY(0);
        busy.current = false;
      } else {
        // Let the card visibly fly off in its direction before it's spliced
        // out (or moved to the back) of the queue — the DOM node (and its
        // current x/y mid-drag or not) sticks around for the animation
        // instead of vanishing.
        setLeaving({ id: card.id, axis, direction, decision });
        exitTimer.current = setTimeout(() => {
          exitTimer.current = null;
          setCards((prev) => {
            const rest = prev.filter((c) => c.id !== card.id);
            return decision === "defer" ? [...rest, card] : rest;
          });
          setDragX(0);
          setDragY(0);
          setLeaving(null);
          busy.current = false;
          flushReconciliation();
        }, EXIT_MS);
      }

      if (isDemoDeck) {
        toast.success("Demo decision recorded locally.");
        flushReconciliation();
      } else if (decision === "yes" || decision === "no" || decision === "remind_later") {
        decide(card, decision);
      } else {
        flushReconciliation();
      }
      // "defer" never reaches the server — it's a same-session reorder only.
    },
    [top, decide, reduce, isDemoDeck, flushReconciliation],
  );

  // Trackpad: horizontal wheel travel past the threshold commits. Damped so
  // a fast flick tracks like a controlled drag instead of snapping straight
  // to committed.
  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      if (!top) return;
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // vertical scroll, not a swipe
      wheelAcc.current += e.deltaX * WHEEL_DAMPING;
      setDragX(Math.max(-WHEEL_CLAMP_PX, Math.min(WHEEL_CLAMP_PX, wheelAcc.current)));
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      wheelTimer.current = setTimeout(() => {
        wheelAcc.current = 0;
        setDragX(0);
      }, SWIPE_IDLE_MS);
      if (Math.abs(wheelAcc.current) >= SWIPE_COMMIT_PX) {
        const decision: Decision = wheelAcc.current > 0 ? "yes" : "no";
        wheelAcc.current = 0;
        if (wheelTimer.current) {
          clearTimeout(wheelTimer.current);
          wheelTimer.current = null;
        }
        commit(decision);
      }
    },
    [top, commit],
  );

  // Pointer-based replacement for framer-motion's `drag`/`onDrag`/
  // `onDragEnd` (no `dragConstraints` were ever set on the old
  // `motion.div`, so `dragElastic={0.18}` was inert — free 1:1 tracking is
  // the same behavior, not a simplification of it). `setPointerCapture`
  // keeps the gesture tracking even if the pointer leaves the card's
  // bounds mid-swipe, matching how the old drag gesture never "let go"
  // early either.
  const onCardPointerDown = useCallback(
    (e: React.PointerEvent, interactive: boolean) => {
      if (!interactive || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragOrigin.current = { x: e.clientX, y: e.clientY };
      dragMoved.current = false;
      setIsDragging(true);
    },
    [],
  );

  const onCardPointerMove = useCallback(
    (e: React.PointerEvent, interactive: boolean) => {
      if (!interactive || !dragOrigin.current) return;
      const x = e.clientX - dragOrigin.current.x;
      const y = e.clientY - dragOrigin.current.y;
      if (Math.abs(x) > 4 || Math.abs(y) > 4) dragMoved.current = true;
      setDragX(x);
      setDragY(y);
    },
    [],
  );

  const onCardPointerEnd = useCallback(
    (e: React.PointerEvent, interactive: boolean) => {
      if (!interactive || !dragOrigin.current) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      const x = e.clientX - dragOrigin.current.x;
      const y = e.clientY - dragOrigin.current.y;
      dragOrigin.current = null;
      setIsDragging(false);
      if (Math.abs(x) >= Math.abs(y)) {
        if (x >= SWIPE_COMMIT_PX) commit("yes");
        else if (x <= -SWIPE_COMMIT_PX) commit("no");
        else {
          setDragX(0);
          setDragY(0);
        }
      } else {
        if (y <= -SWIPE_COMMIT_PX) commit("remind_later");
        else if (y >= SWIPE_COMMIT_PX) commit("defer");
        else {
          setDragX(0);
          setDragY(0);
        }
      }
    },
    [commit],
  );

  const onCardPointerCancel = useCallback((e: React.PointerEvent, interactive: boolean) => {
    if (!interactive || !dragOrigin.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    dragOrigin.current = null;
    dragMoved.current = true;
    setIsDragging(false);
    setDragX(0);
    setDragY(0);
  }, []);

  // Click-to-confirm is only a "click" if the pointer never actually moved
  // (see the dragMoved ref comment above) — a real drag already resolved
  // its own outcome in onCardPointerEnd.
  const onCardClick = useCallback(
    (interactive: boolean) => {
      if (!interactive || dragMoved.current) return;
      commit("yes");
    },
    [commit],
  );


  // Glow reads from whichever decision is currently "live" — a card being
  // dragged past the threshold, or one already committed and flying off.
  // Alpha is deliberately tiny: a hint of color, not a flash.
  const activeDecision: Decision | null = leaving
    ? leaving.decision
    : dragX !== 0
      ? dragX > 0
        ? "yes"
        : "no"
      : dragY !== 0
        ? dragY < 0
          ? "remind_later"
          : "defer"
        : null;
  const dragMagnitude = Math.max(Math.abs(dragX), Math.abs(dragY));
  const dragProgress = Math.min(1, dragMagnitude / SWIPE_COMMIT_PX);
  const glowAlpha = leaving ? 0.14 : dragProgress * 0.12;

  const showGrid = stackKind === "triage" && !selectedKind;

  // Put keyboard users on the newly active decision surface after entering a
  // deck or advancing a card. A cleared queue receives focus before the grid
  // returns, so its completion message is not lost.
  useEffect(() => {
    const focusTarget = triageFocusTarget(Boolean(top?.id), showGrid);
    if (focusTarget === "card") activeCardRef.current?.focus();
    else if (focusTarget === "empty") emptyStateRef.current?.focus();
  }, [top?.id, showGrid]);

  const onCardKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const decision = triageShortcutDecision(e.key, {
        focusedCard: e.currentTarget === e.target,
        isTextEntry: e.currentTarget.isContentEditable,
        // nativeEvent.isComposing is the standards signal; 229 keeps the
        // guard effective for older/browser-compat IME keyboard events.
        isComposing: e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229,
        repeat: e.repeat,
        hasModifier: e.metaKey || e.ctrlKey || e.altKey,
      });
      if (!decision) return;
      e.preventDefault();
      commit(decision);
    },
    [commit],
  );

  return (
    <div className="t-m31-triage-deck" style={{ perspective: 1600 }}>
      {/* Grid<->deck used to cross-fade via AnimatePresence mode="wait" (old
          view exits, then new view enters). Plain remount + a fade-in on
          mount (tw-animate-css, keyed off the two branches' distinct `key`s)
          keeps the "something just changed" read; the exit half of the
          cross-fade is the one piece of polish this swap gives up, on a
          container-swap transition rather than the swipe gesture itself. */}
      {showGrid ? (
        <div key="grid" className="animate-in fade-in motion-reduce:duration-0 duration-300">
          <TriageDeckGrid counts={counts} onSelect={openKind} />
        </div>
      ) : (
        <div key="deck" className="animate-in fade-in motion-reduce:duration-0 flex flex-col gap-4 duration-300">
            {stackKind === "triage" && selectedKind ? (
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setSelectedKind(null)}
                  className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  <ArrowLeftIcon className="size-4" /> {KIND_META[selectedKind].label}
                </button>
                {hasSessionHistory ? (
                  <button
                    type="button"
                    onClick={undoDeck}
                    className="text-sm text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
                  >
                    Undo this deck
                  </button>
                ) : null}
              </div>
            ) : null}

            {!top ? (
              <div
                ref={emptyStateRef}
                tabIndex={-1}
                role="status"
                className="flex h-64 items-center justify-center rounded-xl border border-dashed border-border"
              >
                <p className="text-sm text-muted-foreground">
                  {stackKind === "gatsby-suggestion" ? "No suggestions right now." : "Queue clear."}
                </p>
              </div>
            ) : (
              <>
                <div className="relative h-64 select-none" onWheel={onWheel}>
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -inset-3 rounded-[18px] transition-[box-shadow] duration-150 ease-out"
                    style={{
                      boxShadow: activeDecision
                        ? `0 0 0 1px rgba(${FLASH_GLOW[activeDecision]}, ${Math.min(1, glowAlpha * 5)})` /* #50: crisp hairline, no blur/glow */
                        : "0 0 0 0 rgba(0,0,0,0)",
                    }}
                  />
                  {deckCards.slice(0, 3).reverse().map((card, i, arr) => {
                    const depth = arr.length - 1 - i; // 0 = top card
                    const isTop = depth === 0;
                    const isLeaving = leaving?.id === card.id;
                    const interactive = isTriageCardInteractive(isTop, isLeaving);
                    // Same numbers framer-motion's `animate` prop used to
                    // compute — only the mechanism (an inline `transform`
                    // string instead of a motion-value object) changed.
                    const transform = isLeaving
                      ? `translate3d(${leaving.axis === "x" ? leaving.direction * EXIT_TRAVEL_PX : 0}px, ${
                          leaving.axis === "y" ? leaving.direction * EXIT_TRAVEL_PX : depth * STACK_Y_STEP
                        }px, 0) scale(${1 - depth * STACK_SCALE_STEP}) rotate(${
                          leaving.axis === "x" ? leaving.direction * EXIT_ROTATE_DEG : 0
                        }deg)`
                      : `translate3d(${isTop ? dragX : 0}px, ${
                          depth * STACK_Y_STEP + (isTop ? dragY : 0)
                        }px, 0) scale(${1 - depth * STACK_SCALE_STEP}) rotate(${
                          isTop && !reduce ? dragX / 32 : 0
                        }deg)`;
                    const opacity = isLeaving ? 0 : stackOpacity(depth);
                    // No transition while the top card is being actively
                    // dragged — it must track the pointer with zero lag.
                    // Every other case (snap-back, stack settle, fly-off)
                    // gets the same eased tween framer-motion's `transition`
                    // prop used to apply once a drag gesture ended.
                    const transitionMs = reduce ? 0 : EXIT_MS;
                    const cardTransition =
                      isTop && isDragging
                        ? "none"
                        : `transform ${transitionMs}ms ${EASE_OUT_CSS}, opacity ${transitionMs}ms ${EASE_OUT_CSS}`;
                    return (
                      <div
                        key={card.id}
                        ref={interactive ? activeCardRef : undefined}
                        role={interactive ? "button" : undefined}
                        tabIndex={interactive ? 0 : undefined}
                        aria-label={interactive ? `Triage card: ${card.question}` : undefined}
                        aria-describedby={interactive ? "triage-keyboard-instructions" : undefined}
                        className={cn(
                          "absolute inset-x-0 top-0 flex h-60 touch-none flex-col justify-between rounded-xl border border-border bg-card p-6 shadow-xs outline-none",
                          interactive && "cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                        )}
                        style={{
                          zIndex: isLeaving ? 20 : 10 - depth,
                          pointerEvents: interactive ? "auto" : "none",
                          transform,
                          opacity,
                          transition: cardTransition,
                        }}
                        onKeyDown={onCardKeyDown}
                        onPointerDown={(e) => onCardPointerDown(e, interactive)}
                        onPointerMove={(e) => onCardPointerMove(e, interactive)}
                        onPointerUp={(e) => onCardPointerEnd(e, interactive)}
                        onPointerCancel={(e) => onCardPointerCancel(e, interactive)}
                        onClick={() => onCardClick(interactive)}
                        onContextMenu={(e) => {
                          if (!interactive) return;
                          e.preventDefault();
                          commit("no");
                        }}
                      >
                        <div className="flex flex-col gap-2">
                          <p className="text-lg font-medium leading-snug text-foreground">{card.question}</p>
                          <p className="text-sm text-muted-foreground">{card.context}</p>
                          {card.kind === "club_review" && clubDuplicateHints.length > 0 ? (
                            <div className="flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
                              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
                              <span>
                                {clubDuplicateHints[0]}
                                {clubDuplicateHints.length > 1
                                  ? ` (+${clubDuplicateHints.length - 1} more)`
                                  : ""}
                              </span>
                            </div>
                          ) : null}
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="flex items-center gap-1.5 text-muted-foreground">
                            <XIcon className="size-4" /> {card.noLabel}
                          </span>
                          {card.meta ? (
                            <span className="text-xs text-muted-foreground">{card.meta}</span>
                          ) : null}
                          <span className="flex items-center gap-1.5 text-foreground">
                            {card.yesLabel} <CheckIcon className="size-4" />
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => commit("no")}
                      className="rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {top.noLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => commit("remind_later")}
                      className="rounded-md border border-border px-3 py-1.5 text-sm text-amber-600 transition-colors hover:bg-amber-500/10 dark:text-amber-400"
                    >
                      Remind later
                    </button>
                    <button
                      type="button"
                      onClick={() => commit("defer")}
                      className="rounded-md border border-border px-3 py-1.5 text-sm text-blue-600 transition-colors hover:bg-blue-500/10 dark:text-blue-400"
                    >
                      Skip
                    </button>
                    <button
                      type="button"
                      onClick={() => commit("yes")}
                      className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
                    >
                      {top.yesLabel}
                    </button>
                  </div>
                  <span className="text-xs text-muted-foreground">{deckCards.length} left</span>
                </div>

                <p id="triage-keyboard-instructions" className="text-xs text-muted-foreground">
                  Focus the triage card to use Arrow keys: right confirms, left dismisses, up reminds later,
                  and down skips. Enter or Space confirms; you can also use the decision buttons below. Swipe and pointer controls remain available.
                </p>
              </>
            )}
          </div>
      )}
    </div>
  );
}
