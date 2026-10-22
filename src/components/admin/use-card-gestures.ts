"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  Decision,
  LeavingCard,
} from "@/components/admin/use-triage-queue";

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
export function triageFocusTarget(
  hasTopCard: boolean,
  showGrid: boolean,
): "card" | "empty" | null {
  if (hasTopCard) return "card";
  return showGrid ? null : "empty";
}

export function isTriageCardInteractive(
  isTop: boolean,
  isLeaving: boolean,
): boolean {
  return isTop && !isLeaving;
}

export function triageShortcutDecision(
  key: string,
  context: TriageShortcutContext,
): Decision | null {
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
  if (key === "a" || key === "A") return "yes";
  return null;
}

/** Daisy tokens for the ring around the deck. Right/left are the two
 * server-resolved decisions; up/down are snooze and client-only skip. */
const DECISION_RING: Record<Decision, string> = {
  yes: "var(--primary)",
  no: "var(--destructive)",
  remind_later: "var(--saints)",
  defer: "var(--forest)",
};
export function decisionRing(decision: Decision): string {
  return DECISION_RING[decision];
}

/** The decision currently "live": one already flying off, else the drag direction. */
export function liveDecision(
  leaving: Decision | null,
  dragX: number,
  dragY: number,
): Decision | null {
  if (leaving) return leaving;
  if (dragX !== 0) return dragX > 0 ? "yes" : "no";
  if (dragY !== 0) return dragY < 0 ? "remind_later" : "defer";
  return null;
}

// A two-finger trackpad flick arrives as a burst of wheel events with deltaX;
// this is how much horizontal travel counts as a committed swipe.
export const SWIPE_COMMIT_PX = 110;
// A flick's momentum keeps firing after the gesture ends, so the accumulator
// resets once the stream goes quiet.
const SWIPE_IDLE_MS = 140;
// Raw trackpad deltaX feels twitchy 1:1; damping makes a flick track like a drag.
const WHEEL_DAMPING = 0.6;
const WHEEL_CLAMP_PX = 120;

/** Pointer, wheel and keyboard gestures for the top card. Knows nothing about
 * the queue: it reports a Decision through `commit`. */
export function useCardGestures({
  hasTop,
  topId,
  showGrid,
  leaving,
  commit,
}: {
  hasTop: boolean;
  topId: string | undefined;
  showGrid: boolean;
  leaving: LeavingCard | null;
  commit: (decision: Decision, onSettled?: () => void) => void;
}) {
  const [expandedId, setExpandedId] = useState<string>();
  const expanded = expandedId !== undefined && expandedId === topId;
  const [dragX, setDragX] = useState(0);
  const [dragY, setDragY] = useState(0);
  // Off mid-drag (the card tracks the pointer with zero lag), on for
  // snap-back and fly-off.
  const [isDragging, setIsDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number } | null>(null);
  // The browser synthesizes a `click` after a real drag too; past a few px of
  // movement it is "a drag, not a tap" and the click handler skips committing.
  const dragMoved = useRef(false);
  const wheelAcc = useRef(0);
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeCardRef = useRef<HTMLDivElement>(null);
  const emptyStateRef = useRef<HTMLDivElement>(null);

  useEffect(
    () => () => {
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
    },
    [],
  );

  const reset = useCallback(() => {
    setDragX(0);
    setDragY(0);
  }, []);

  /** Every route to a decision (swipe, key, button, click) goes through here. */
  const choose = useCallback(
    (decision: Decision) => commit(decision, reset),
    [commit, reset],
  );

  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      if (!hasTop) return;
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // vertical scroll, not a swipe
      wheelAcc.current += e.deltaX * WHEEL_DAMPING;
      setDragX(
        Math.max(-WHEEL_CLAMP_PX, Math.min(WHEEL_CLAMP_PX, wheelAcc.current)),
      );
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
        choose(decision);
      }
    },
    [hasTop, choose],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent, interactive: boolean) => {
      if (
        !interactive ||
        !e.isPrimary ||
        (e.pointerType === "mouse" && e.button !== 0)
      )
        return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragOrigin.current = { x: e.clientX, y: e.clientY };
      dragMoved.current = false;
      setIsDragging(true);
    },
    [],
  );

  const onPointerMove = useCallback(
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

  const onPointerUp = useCallback(
    (e: React.PointerEvent, interactive: boolean) => {
      if (!interactive || !dragOrigin.current) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId))
        e.currentTarget.releasePointerCapture(e.pointerId);
      const x = e.clientX - dragOrigin.current.x;
      const y = e.clientY - dragOrigin.current.y;
      dragOrigin.current = null;
      setIsDragging(false);
      if (Math.abs(x) >= Math.abs(y)) {
        if (x >= SWIPE_COMMIT_PX) choose("yes");
        else if (x <= -SWIPE_COMMIT_PX) choose("no");
        else reset();
      } else if (y <= -SWIPE_COMMIT_PX) choose("remind_later");
      else if (y >= SWIPE_COMMIT_PX) choose("defer");
      else reset();
    },
    [choose, reset],
  );

  const onPointerCancel = useCallback(
    (e: React.PointerEvent, interactive: boolean) => {
      if (!interactive || !dragOrigin.current) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId))
        e.currentTarget.releasePointerCapture(e.pointerId);
      dragOrigin.current = null;
      dragMoved.current = true;
      setIsDragging(false);
      reset();
    },
    [reset],
  );

  // A tap only counts if the pointer never moved; a real drag already
  // resolved its own outcome in onPointerUp.
  const onClick = useCallback(
    (interactive: boolean) => {
      if (!interactive || dragMoved.current) return;
      setExpandedId((id) => (id === topId ? undefined : topId));
    },
    [topId],
  );

  // Put keyboard users on the active decision surface after entering a deck
  // or advancing a card. A cleared queue takes focus before the grid returns,
  // so its completion message is not lost.
  useEffect(() => {
    const target = triageFocusTarget(Boolean(topId), showGrid);
    if (target === "card") activeCardRef.current?.focus();
    else if (target === "empty") emptyStateRef.current?.focus();
  }, [topId, showGrid]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const decision = triageShortcutDecision(e.key, {
        focusedCard: e.currentTarget === e.target,
        isTextEntry: e.currentTarget.isContentEditable,
        // isComposing is the standard signal; 229 covers older IME events.
        isComposing: e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229,
        repeat: e.repeat,
        hasModifier: e.metaKey || e.ctrlKey || e.altKey,
      });
      if (!decision) return;
      e.preventDefault();
      choose(decision);
    },
    [choose],
  );

  const activeDecision = liveDecision(leaving?.decision ?? null, dragX, dragY);
  const dragProgress = Math.min(
    1,
    Math.max(Math.abs(dragX), Math.abs(dragY)) / SWIPE_COMMIT_PX,
  );

  return {
    view: { expanded, dragX, dragY, isDragging, activeDecision, dragProgress },
    refs: { activeCardRef, emptyStateRef },
    choose,
    on: {
      wheel: onWheel,
      pointerDown: onPointerDown,
      pointerMove: onPointerMove,
      pointerUp: onPointerUp,
      pointerCancel: onPointerCancel,
      click: onClick,
      keyDown: onKeyDown,
    },
  };
}
