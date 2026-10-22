// @vitest-environment jsdom
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCardGestures } from "../use-card-gestures";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Gestures = ReturnType<typeof useCardGestures>;
let host: HTMLDivElement | null = null;
afterEach(() => { host?.remove(); host = null; });

function setup() {
  const commit = vi.fn();
  const ref: { current: Gestures | null } = { current: null };
  function Probe() {
    ref.current = useCardGestures({ hasTop: true, topId: "c1", showGrid: false, leaving: null, commit });
    return null;
  }
  host = document.createElement("div");
  document.body.appendChild(host);
  act(() => { createRoot(host!).render(createElement(Probe)); });
  return { commit, g: () => ref.current! };
}

const pointer = (x: number, y: number) =>
  ({
    isPrimary: true,
    pointerType: "touch",
    pointerId: 1,
    clientX: x,
    clientY: y,
    currentTarget: { setPointerCapture() {}, hasPointerCapture: () => false, releasePointerCapture() {} },
  }) as unknown as React.PointerEvent;

describe("useCardGestures onClick", () => {
  it("toggles expanded and never commits a decision", () => {
    const { commit, g } = setup();
    expect(g().view.expanded).toBe(false);
    act(() => g().on.click(true));
    expect(g().view.expanded).toBe(true);
    act(() => g().on.click(true));
    expect(g().view.expanded).toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });

  it("ignores clicks on a non-interactive card", () => {
    const { commit, g } = setup();
    act(() => g().on.click(false));
    expect(g().view.expanded).toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });

  it("skips the click that follows a drag, then a fresh tap toggles again", () => {
    const { commit, g } = setup();
    act(() => g().on.pointerDown(pointer(0, 0), true));
    act(() => g().on.pointerMove(pointer(20, 0), true));
    act(() => g().on.pointerUp(pointer(20, 0), true));
    act(() => g().on.click(true));
    expect(g().view.expanded).toBe(false);
    expect(commit).not.toHaveBeenCalled();

    act(() => g().on.pointerDown(pointer(0, 0), true));
    act(() => g().on.pointerUp(pointer(0, 0), true));
    act(() => g().on.click(true));
    expect(g().view.expanded).toBe(true);
    expect(commit).not.toHaveBeenCalled();
  });
});
