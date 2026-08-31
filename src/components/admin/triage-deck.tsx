"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeftIcon, CheckIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";
import { resolveTriageCardAction } from "@/app/admin/actions";
import { DEMO_TRIAGE_CARDS, useDemoMode } from "@/components/admin/admin-experience";
import { KIND_META, KIND_ORDER, TriageDeckGrid } from "@/components/admin/triage-deck-grid";
import type { TriageCard, TriageKind } from "@/lib/types";

type Decision = "yes" | "no" | "remind_later" | "defer";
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
  const [leaving, setLeaving] = useState<LeavingCard | null>(null);
  // The grid landing screen only applies to the real triage deck — the
  // gatsby-suggestion stack (a flat list of feature ideas, not kind-sorted
  // triage) skips it and goes straight to the flat deck like before.
  const [selectedKind, setSelectedKind] = useState<TriageKind | null>(null);
  const reduce = useReducedMotion();

  const inFlight = useRef(0);
  const wheelAcc = useRef(0);
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);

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

  // Fires the optimistic server call and reconciles the queue once it
  // lands. Removal of the decided card from `cards` is handled separately
  // by `commit`, timed to the exit animation rather than the network.
  const decide = useCallback((card: TriageCard, decision: "yes" | "no" | "remind_later") => {
    inFlight.current += 1;

    void resolveTriageCardAction({ cardId: card.id, decision }).then((result) => {
      inFlight.current -= 1;
      if (!result.ok) {
        toast.error(result.error);
        setCards((prev) => (prev.some((c) => c.id === card.id) ? prev : [card, ...prev]));
        return;
      }
      toast.success(result.data.message);
      // Reconcile with the server only once every gesture has landed —
      // otherwise a fast third swipe gets undone by the first response.
      if (inFlight.current === 0) setCards(result.data.cards);
    });
  }, []);

  const commit = useCallback(
    (decision: Decision) => {
      if (!top || busy.current) return;
      const card = top;
      const axis: ExitAxis = decision === "yes" || decision === "no" ? "x" : "y";
      // yes -> right (+x), no -> left (-x), remind_later -> up (-y), defer -> down (+y)
      const direction: ExitDirection =
        decision === "yes" ? 1 : decision === "no" ? -1 : decision === "remind_later" ? -1 : 1;
      busy.current = true;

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
        setTimeout(() => {
          setCards((prev) => {
            const rest = prev.filter((c) => c.id !== card.id);
            return decision === "defer" ? [...rest, card] : rest;
          });
          setDragX(0);
          setDragY(0);
          setLeaving(null);
          busy.current = false;
        }, EXIT_MS);
      }

      if (isDemoDeck) {
        toast.success("Demo decision recorded locally.");
      } else if (decision === "yes" || decision === "no" || decision === "remind_later") {
        decide(card, decision);
      }
      // "defer" never reaches the server — it's a same-session reorder only.
    },
    [top, decide, reduce, isDemoDeck],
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
        commit(decision);
      }
    },
    [top, commit],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight") commit("yes");
      else if (e.key === "ArrowLeft") commit("no");
      else if (e.key === "ArrowUp") commit("remind_later");
      else if (e.key === "ArrowDown") commit("defer");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commit]);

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

  return (
    <div style={{ perspective: 1600 }}>
      <AnimatePresence mode="wait" initial={false}>
        {showGrid ? (
          <motion.div
            key="grid"
            initial={{ opacity: 0, rotateY: -10 }}
            animate={{ opacity: 1, rotateY: 0 }}
            exit={{ opacity: 0, rotateY: 10 }}
            transition={{ duration: reduce ? 0 : 0.3, ease: EASE_OUT }}
          >
            <TriageDeckGrid counts={counts} onSelect={setSelectedKind} />
          </motion.div>
        ) : (
          <motion.div
            key="deck"
            initial={{ opacity: 0, rotateY: 10 }}
            animate={{ opacity: 1, rotateY: 0 }}
            exit={{ opacity: 0, rotateY: -10 }}
            transition={{ duration: reduce ? 0 : 0.3, ease: EASE_OUT }}
            className="flex flex-col gap-4"
          >
            {stackKind === "triage" && selectedKind ? (
              <button
                type="button"
                onClick={() => setSelectedKind(null)}
                className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <ArrowLeftIcon className="size-4" /> {KIND_META[selectedKind].label}
              </button>
            ) : null}

            {!top ? (
              <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-border">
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
                        ? `0 0 24px 4px rgba(${FLASH_GLOW[activeDecision]}, ${glowAlpha})`
                        : "0 0 0 0 rgba(0,0,0,0)",
                    }}
                  />
                  {deckCards.slice(0, 3).reverse().map((card, i, arr) => {
                    const depth = arr.length - 1 - i; // 0 = top card
                    const isTop = depth === 0;
                    const isLeaving = leaving?.id === card.id;
                    const interactive = isTop && !isLeaving;
                    return (
                      <motion.div
                        key={card.id}
                        className={cn(
                          "absolute inset-x-0 top-0 flex h-60 flex-col justify-between rounded-xl border border-border bg-card p-6 shadow-xs",
                          interactive && "cursor-pointer",
                        )}
                        style={{
                          zIndex: isLeaving ? 20 : 10 - depth,
                          pointerEvents: interactive ? "auto" : "none",
                        }}
                        animate={
                          isLeaving
                            ? {
                                x: leaving.axis === "x" ? leaving.direction * EXIT_TRAVEL_PX : 0,
                                y:
                                  leaving.axis === "y"
                                    ? leaving.direction * EXIT_TRAVEL_PX
                                    : depth * STACK_Y_STEP,
                                scale: 1 - depth * STACK_SCALE_STEP,
                                rotate: leaving.axis === "x" ? leaving.direction * EXIT_ROTATE_DEG : 0,
                                opacity: 0,
                              }
                            : {
                                x: isTop ? dragX : 0,
                                y: depth * STACK_Y_STEP + (isTop ? dragY : 0),
                                scale: 1 - depth * STACK_SCALE_STEP,
                                rotate: isTop && !reduce ? dragX / 32 : 0,
                                opacity: stackOpacity(depth),
                              }
                        }
                        transition={{ duration: reduce ? 0 : EXIT_MS / 1000, ease: EASE_OUT }}
                        drag={interactive}
                        dragSnapToOrigin
                        dragElastic={0.18}
                        onDrag={(_, info) => {
                          if (!interactive) return;
                          setDragX(info.offset.x);
                          setDragY(info.offset.y);
                        }}
                        onDragEnd={(_, info) => {
                          if (!interactive) return;
                          const { x, y } = info.offset;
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
                        }}
                        onClick={() => interactive && commit("yes")}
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
                      </motion.div>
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

                <p className="text-xs text-muted-foreground">
                  Swipe or click right to confirm · swipe or right-click to dismiss · swipe up to snooze ·
                  swipe down to skip · ← → ↑ ↓
                </p>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
