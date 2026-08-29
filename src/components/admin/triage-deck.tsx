"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  CalendarCheckIcon,
  CheckIcon,
  ClockIcon,
  FileTextIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";
import { resolveTriageCardAction } from "@/app/admin/actions";
import type { TriageCard, TriageKind } from "@/lib/types";

type Decision = "yes" | "no" | "remind_later" | "defer";
type ExitAxis = "x" | "y";
type ExitDirection = 1 | -1;
type LeavingCard = { id: string; axis: ExitAxis; direction: ExitDirection; decision: Decision };

/** Glow color flashed behind a card as it exits, so the outcome reads at a
 *  glance instead of only through the (small, easy-to-miss) label text.
 *  Right/left map to the deck's two server-resolved decisions (present,
 *  no-show); up/down map to the two non-terminal ones — snooze the card
 *  (server-side, resurfaces tomorrow) or defer it to the back of today's
 *  queue (client-only reorder, never touches the server). */
const FLASH_GLOW: Record<Decision, string> = {
  yes: "shadow-[0_0_0_3px_rgba(34,197,94,0.55),0_0_48px_10px_rgba(34,197,94,0.35)]",
  no: "shadow-[0_0_0_3px_rgba(239,68,68,0.55),0_0_48px_10px_rgba(239,68,68,0.35)]",
  remind_later: "shadow-[0_0_0_3px_rgba(234,179,8,0.55),0_0_48px_10px_rgba(234,179,8,0.35)]",
  defer: "shadow-[0_0_0_3px_rgba(59,130,246,0.55),0_0_48px_10px_rgba(59,130,246,0.35)]",
};

const KIND_META: Record<TriageKind, { label: string; icon: typeof ClockIcon }> = {
  hours_request: { label: "Hours approval", icon: ClockIcon },
  staffing: { label: "Opportunities", icon: UsersIcon },
  club_review: { label: "Club review", icon: FileTextIcon },
  attendance: { label: "Attendance", icon: CalendarCheckIcon },
};
const KIND_ORDER: TriageKind[] = ["hours_request", "staffing", "club_review", "attendance"];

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
// exit reads as part of the same gesture, not a separate step. Slowed from
// an earlier 180ms — fast enough to feel snappy still read as a blur instead
// of a legible transition.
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
}: {
  initialCards: TriageCard[];
  stackKind?: "triage" | "gatsby-suggestion";
}) {
  const [cards, setCards] = useState(initialCards);
  const [kindFilter, setKindFilter] = useState<TriageKind | "all">("all");
  const [dragX, setDragX] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [leaving, setLeaving] = useState<LeavingCard | null>(null);
  const reduce = useReducedMotion();

  const inFlight = useRef(0);
  const wheelAcc = useRef(0);
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);

  const countsByKind = useMemo(() => {
    const counts = new Map<TriageKind, number>();
    for (const c of cards) counts.set(c.kind, (counts.get(c.kind) ?? 0) + 1);
    return counts;
  }, [cards]);

  const deckCards = useMemo(
    () => (kindFilter === "all" ? cards : cards.filter((c) => c.kind === kindFilter)),
    [cards, kindFilter],
  );

  const top = deckCards[0] ?? null;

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

      if (decision === "yes" || decision === "no" || decision === "remind_later") {
        decide(card, decision);
      }
      // "defer" never reaches the server — it's a same-session reorder only.
    },
    [top, decide, reduce],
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

  const showSelector = stackKind === "triage" && cards.length > 0;

  return (
    <div className="flex flex-col gap-4">
      {showSelector && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setKindFilter("all")}
            aria-pressed={kindFilter === "all"}
            className={cn(
              "flex size-16 flex-col items-center justify-center gap-1 rounded-lg border text-xs font-medium transition-colors",
              kindFilter === "all"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-muted",
            )}
          >
            <span className="text-base font-semibold tabular-nums">{cards.length}</span>
            All
          </button>
          {KIND_ORDER.filter((k) => (countsByKind.get(k) ?? 0) > 0).map((k) => {
            const meta = KIND_META[k];
            const Icon = meta.icon;
            const count = countsByKind.get(k) ?? 0;
            const active = kindFilter === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(active ? "all" : k)}
                aria-pressed={active}
                className={cn(
                  "flex size-16 flex-col items-center justify-center gap-1 rounded-lg border text-[11px] font-medium leading-tight transition-colors",
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted",
                )}
              >
                <Icon className="size-4" aria-hidden />
                <span className="tabular-nums">{count}</span>
                <span className="text-center">{meta.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {!top ? (
        <div className="flex h-64 items-center justify-center rounded-[11px] border border-dashed border-border">
          <p className="text-sm text-muted-foreground">
            {stackKind === "gatsby-suggestion"
              ? "No suggestions right now."
              : kindFilter === "all"
                ? "Queue clear."
                : "Nothing in this deck."}
          </p>
        </div>
      ) : (
        <>
          <div className="relative h-64 select-none" onWheel={onWheel}>
            {deckCards.slice(0, 3).reverse().map((card, i, arr) => {
              const depth = arr.length - 1 - i; // 0 = top card
              const isTop = depth === 0;
              const isLeaving = leaving?.id === card.id;
              const interactive = isTop && !isLeaving;
              return (
                <motion.div
                  key={card.id}
                  className={cn(
                    "absolute inset-x-0 top-0 flex h-60 flex-col justify-between rounded-[11px] border border-border bg-card p-6 shadow-xs transition-shadow",
                    interactive && "cursor-pointer",
                    isLeaving && FLASH_GLOW[leaving.decision],
                  )}
                  style={{
                    zIndex: isLeaving ? 20 : 10 - depth,
                    pointerEvents: interactive ? "auto" : "none",
                  }}
                  animate={
                    isLeaving
                      ? {
                          x: leaving.axis === "x" ? leaving.direction * EXIT_TRAVEL_PX : depth * 0,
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
                Defer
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
            swipe down to defer · ← → ↑ ↓
          </p>
        </>
      )}
    </div>
  );
}
