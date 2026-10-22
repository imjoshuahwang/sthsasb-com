"use client";

import { ArrowLeftIcon, CheckIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { EASE_OUT_CSS } from "@/lib/ease";
import { cn } from "@/lib/utils";
import { KIND_META, TriageDeckGrid } from "@/components/admin/triage-deck-grid";
import { decisionRing, isTriageCardInteractive, useCardGestures } from "@/components/admin/use-card-gestures";
import { EXIT_MS, useTriageQueue } from "@/components/admin/use-triage-queue";
import { TriageBulkApprove } from "@/components/admin/triage-deck-bulk";
import { Button } from "@/components/ui/button";
import type { TriageCard } from "@/lib/types";

export type { Decision } from "@/components/admin/use-triage-queue";
export { isTriageCardInteractive, triageFocusTarget, triageShortcutDecision } from "@/components/admin/use-card-gestures";

// How far a committed card flies, and how it tilts, before it leaves the queue.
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
  return (
    <TriageDeckContent
      initialCards={initialCards}
      stackKind={stackKind}
      clubDuplicateHints={clubDuplicateHints}
    />
  );
}

function TriageDeckContent({
  initialCards,
  stackKind = "triage",
  clubDuplicateHints = [],
}: {
  initialCards: TriageCard[];
  stackKind?: "triage" | "gatsby-suggestion";
  clubDuplicateHints?: string[];
}) {
  const queue = useTriageQueue({ initialCards, stackKind });
  const { top, deckCards, leaving, showGrid, selectedKind, reduce } = queue;
  const { view: v, refs: { activeCardRef, emptyStateRef }, on, choose } = useCardGestures({
    hasTop: Boolean(top),
    topId: top?.id,
    showGrid,
    leaving,
    commit: queue.commit,
  });

  return (
    <div className="t-m31-triage-deck" style={{ perspective: 1600 }}>
      {showGrid ? (
        <div key="grid" className="animate-in fade-in motion-reduce:duration-0 duration-300">
          <TriageDeckGrid counts={queue.counts} onSelect={queue.openKind} />
        </div>
      ) : (
        <div key="deck" className="animate-in fade-in motion-reduce:duration-0 flex flex-col gap-4 duration-300">
          {stackKind === "triage" && selectedKind ? (
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={queue.closeKind}
                className="flex min-h-11 w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <ArrowLeftIcon className="size-4" /> {KIND_META[selectedKind].label}
              </button>
              <div className="flex items-center gap-4">
                <TriageBulkApprove cards={queue.bulkCards} busy={queue.bulkBusy} onApprove={queue.approveAll} />
                {queue.hasSessionHistory ? (
                  <button
                    type="button"
                    onClick={queue.undoDeck}
                    className="min-h-11 text-sm text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
                  >
                    Undo this deck
                  </button>
                ) : null}
              </div>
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
              <div className="relative h-64 select-none" onWheel={on.wheel}>
                <div
                  aria-hidden
                  className="pointer-events-none absolute -inset-3 rounded-[18px] transition-opacity duration-150 ease-out"
                  style={{
                    boxShadow: v.activeDecision ? `0 0 0 1px ${decisionRing(v.activeDecision)}` : "none",
                    opacity: leaving ? 1 : v.dragProgress,
                  }}
                />
                {deckCards.slice(0, 3).reverse().map((card, i, arr) => {
                  const depth = arr.length - 1 - i; // 0 = top card
                  const isTop = depth === 0;
                  const isLeaving = leaving?.id === card.id;
                  const interactive = isTriageCardInteractive(isTop, isLeaving);
                  const transform = isLeaving
                    ? `translate3d(${leaving.axis === "x" ? leaving.direction * EXIT_TRAVEL_PX : 0}px, ${
                        leaving.axis === "y" ? leaving.direction * EXIT_TRAVEL_PX : depth * STACK_Y_STEP
                      }px, 0) scale(${1 - depth * STACK_SCALE_STEP}) rotate(${
                        leaving.axis === "x" ? leaving.direction * EXIT_ROTATE_DEG : 0
                      }deg)`
                    : `translate3d(${isTop ? v.dragX : 0}px, ${
                        depth * STACK_Y_STEP + (isTop ? v.dragY : 0)
                      }px, 0) scale(${1 - depth * STACK_SCALE_STEP}) rotate(${
                        isTop && !reduce ? v.dragX / 32 : 0
                      }deg)`;
                  const opacity = isLeaving ? 0 : stackOpacity(depth);
                  // No transition while the top card is dragged: zero lag.
                  const transitionMs = reduce ? 0 : EXIT_MS;
                  const cardTransition =
                    isTop && v.isDragging
                      ? "none"
                      : `transform ${transitionMs}ms ${EASE_OUT_CSS}, opacity ${transitionMs}ms ${EASE_OUT_CSS}`;
                  return (
                    <div
                      key={card.id}
                      ref={interactive ? activeCardRef : undefined}
                      role={interactive ? "button" : undefined}
                      tabIndex={interactive ? 0 : undefined}
                      aria-hidden={interactive ? undefined : true}
                      inert={!interactive}
                      aria-describedby={interactive ? "triage-keyboard-instructions" : undefined}
                      aria-expanded={interactive ? v.expanded : undefined}
                      className={cn(
                        "absolute inset-x-0 top-0 flex touch-none flex-col justify-between rounded-xl border border-border bg-card p-6 shadow-xs outline-none",
                        interactive && v.expanded ? "min-h-60" : "h-60",
                        interactive && "cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                      )}
                      style={{
                        zIndex: isLeaving ? 20 : 10 - depth,
                        pointerEvents: interactive ? "auto" : "none",
                        transform,
                        opacity,
                        transition: cardTransition,
                      }}
                      onKeyDown={on.keyDown}
                      onPointerDown={(e) => on.pointerDown(e, interactive)}
                      onPointerMove={(e) => on.pointerMove(e, interactive)}
                      onPointerUp={(e) => on.pointerUp(e, interactive)}
                      onPointerCancel={(e) => on.pointerCancel(e, interactive)}
                      onClick={() => on.click(interactive)}
                      onContextMenu={(e) => {
                        if (!interactive) return;
                        e.preventDefault();
                        choose("no");
                      }}
                    >
                      <div className="flex flex-col gap-2">
                        <p className="text-lg font-medium leading-snug text-foreground">{card.question}</p>
                        <p className={cn("text-sm text-muted-foreground", !(interactive && v.expanded) && "line-clamp-3")}>{card.context}</p>
                        {card.kind === "club_review" && clubDuplicateHints.length > 0 ? (
                          <div className="flex items-start gap-1.5 text-xs text-saints">
                            <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
                            <span>
                              {clubDuplicateHints[0]}
                              {clubDuplicateHints.length > 1 ? ` (+${clubDuplicateHints.length - 1} more)` : ""}
                            </span>
                          </div>
                        ) : null}
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <XIcon className="size-4" /> {card.noLabel}
                        </span>
                        {card.meta ? <span className="text-xs text-muted-foreground">{card.meta}</span> : null}
                        <span className="flex items-center gap-1.5 text-foreground">
                          {card.yesLabel} <CheckIcon className="size-4" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" className="h-auto min-h-11" onClick={() => choose("no")}>
                  {top.noLabel}
                </Button>
                <Button variant="default" className="h-auto min-h-11" onClick={() => choose("yes")}>
                  {top.yesLabel}
                </Button>
                <Button variant="outline" className="h-auto min-h-11 text-saints" onClick={() => choose("remind_later")}>
                  Remind later
                </Button>
                <Button variant="outline" className="h-auto min-h-11 text-forest" onClick={() => choose("defer")}>
                  Skip
                </Button>
              </div>
              <span className="text-xs text-muted-foreground">{deckCards.length} left</span>

              <p id="triage-keyboard-instructions" className="text-xs text-muted-foreground">
                Arrow keys on the focused card: A or right arrow confirms, left dismisses, up reminds later, down skips.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
