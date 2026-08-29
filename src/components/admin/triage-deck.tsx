"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { CheckIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";
import { resolveTriageCardAction } from "@/app/admin/actions";
import type { TriageCard } from "@/lib/types";

type Decision = "yes" | "no";
type ExitDirection = 1 | -1;
type LeavingCard = { id: string; direction: ExitDirection };

// A two-finger trackpad flick arrives as a burst of wheel events with deltaX;
// this is how much horizontal travel counts as a committed swipe.
const SWIPE_COMMIT_PX = 110;
// A flick's momentum keeps firing wheel events after the gesture is over, so
// the accumulator resets once the stream goes quiet.
const SWIPE_IDLE_MS = 140;

// How long a committed card takes to fly off before it's actually spliced
// out of the queue. Kept in lockstep with the stack's own 0.18s transition
// so the exit reads as part of the same gesture, not a separate step.
const EXIT_MS = 180;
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
}: {
  initialCards: TriageCard[];
  stackKind?: "triage" | "gatsby-suggestion";
}) {
  const [cards, setCards] = useState(initialCards);
  const [dragX, setDragX] = useState(0);
  const [leaving, setLeaving] = useState<LeavingCard | null>(null);
  const reduce = useReducedMotion();

  const inFlight = useRef(0);
  const wheelAcc = useRef(0);
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);

  const top = cards[0] ?? null;

  // Fires the optimistic server call and reconciles the queue once it
  // lands. Removal of the decided card from `cards` is handled separately
  // by `commit`, timed to the exit animation rather than the network.
  const decide = useCallback((card: TriageCard, decision: Decision) => {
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
      const direction: ExitDirection = decision === "yes" ? 1 : -1;
      busy.current = true;

      if (reduce) {
        // No forced motion: remove instantly, same as before.
        setCards((prev) => prev.filter((c) => c.id !== card.id));
        setDragX(0);
        busy.current = false;
      } else {
        // Let the card visibly fly off in `direction` before it's spliced
        // out of the queue — the DOM node (and its current x/rotate, mid-drag
        // or not) sticks around for the animation instead of vanishing.
        setLeaving({ id: card.id, direction });
        setTimeout(() => {
          setCards((prev) => prev.filter((c) => c.id !== card.id));
          setDragX(0);
          setLeaving(null);
          busy.current = false;
        }, EXIT_MS);
      }

      decide(card, decision);
    },
    [top, decide, reduce],
  );

  // Trackpad: horizontal wheel travel past the threshold commits.
  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      if (!top) return;
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // vertical scroll, not a swipe
      wheelAcc.current += e.deltaX;
      setDragX(Math.max(-160, Math.min(160, wheelAcc.current)));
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
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commit]);

  if (!top) {
    return (
      <div className="flex h-64 items-center justify-center rounded-[11px] border border-dashed border-border">
        <p className="text-sm text-muted-foreground">
          {stackKind === "gatsby-suggestion" ? "No suggestions right now." : "Queue clear."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-64 select-none" onWheel={onWheel}>
        {cards.slice(0, 3).reverse().map((card, i, arr) => {
          const depth = arr.length - 1 - i; // 0 = top card
          const isTop = depth === 0;
          const isLeaving = leaving?.id === card.id;
          const interactive = isTop && !isLeaving;
          return (
            <motion.div
              key={card.id}
              className={cn(
                "absolute inset-x-0 top-0 flex h-60 flex-col justify-between rounded-[11px] border border-border bg-card p-6 shadow-xs",
                interactive && "cursor-pointer",
              )}
              style={{
                zIndex: isLeaving ? 20 : 10 - depth,
                pointerEvents: interactive ? "auto" : "none",
              }}
              animate={
                isLeaving
                  ? {
                      x: leaving.direction * EXIT_TRAVEL_PX,
                      y: depth * STACK_Y_STEP,
                      scale: 1 - depth * STACK_SCALE_STEP,
                      rotate: leaving.direction * EXIT_ROTATE_DEG,
                      opacity: 0,
                    }
                  : {
                      x: isTop ? dragX : 0,
                      y: depth * STACK_Y_STEP,
                      scale: 1 - depth * STACK_SCALE_STEP,
                      rotate: isTop && !reduce ? dragX / 24 : 0,
                      opacity: stackOpacity(depth),
                    }
              }
              transition={{ duration: reduce ? 0 : EXIT_MS / 1000, ease: EASE_OUT }}
              drag={interactive ? "x" : false}
              dragSnapToOrigin
              dragElastic={0.35}
              onDrag={(_, info) => interactive && setDragX(info.offset.x)}
              onDragEnd={(_, info) => {
                if (!interactive) return;
                if (info.offset.x >= SWIPE_COMMIT_PX) commit("yes");
                else if (info.offset.x <= -SWIPE_COMMIT_PX) commit("no");
                else setDragX(0);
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
            onClick={() => commit("yes")}
            className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
          >
            {top.yesLabel}
          </button>
        </div>
        <span className="text-xs text-muted-foreground">{cards.length} left</span>
      </div>

      <p className="text-xs text-muted-foreground">
        Swipe or click right to confirm · swipe or right-click to dismiss · ← →
      </p>
    </div>
  );
}
