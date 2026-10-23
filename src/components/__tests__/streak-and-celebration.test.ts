// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StreakLine } from "../streak-line";
import { GoalCelebration, GOAL_SEEN_KEY } from "../goal-celebration";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("StreakLine", () => {
  const html = (weeks: number, pickItBackUp = false) => renderToStaticMarkup(createElement(StreakLine, { weeks, pickItBackUp }));

  it("says weeks in a row", () => {
    expect(html(3)).toContain("3 weeks in a row");
    expect(html(1)).toContain("1 week in a row");
  });

  it("renders nothing without a run", () => {
    expect(html(0)).toBe("");
  });

  it("reads a missed week as an invitation, never a loss", () => {
    const text = html(2, true);
    expect(text).toContain("2 weeks in a row");
    expect(text).toContain("pick it back up");
    expect(text).not.toMatch(/lost|broke|miss|fail/i);
  });
});

function stubMatchMedia(reduced: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: reduced && q.includes("reduce"),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function stubStorage(impl?: Partial<Storage>) {
  const map = new Map<string, string>();
  vi.stubGlobal("localStorage", impl ?? {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  });
}

async function mount(props: { total: number; goal: number }) {
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(GoalCelebration, props)));
  const rerender = (next: { total: number; goal: number }) => act(async () => root.render(createElement(GoalCelebration, next)));
  return { container, rerender };
}

describe("GoalCelebration", () => {
  beforeEach(() => {
    stubStorage();
    stubMatchMedia(false);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("stays away before the goal", async () => {
    const { container } = await mount({ total: 24.5, goal: 25 });
    expect(container.textContent).toBe("");
  });

  it("never appears when the goal is 0", async () => {
    const { container } = await mount({ total: 0, goal: 0 });
    expect(container.textContent).toBe("");
  });

  it("appears when the total crosses the goal", async () => {
    const { container, rerender } = await mount({ total: 24, goal: 25 });
    expect(container.textContent).toBe("");
    await rerender({ total: 25.5, goal: 25 });
    expect(container.textContent).toContain("Goal reached");
    expect(container.textContent).toContain("25 hours");
  });

  it("shows once per device: dismissing stores the flag and a remount stays quiet", async () => {
    const { container } = await mount({ total: 26, goal: 25 });
    const close = container.querySelector("button")!;
    await act(async () => close.click());
    expect(container.textContent).toBe("");
    expect(window.localStorage.getItem(GOAL_SEEN_KEY)).toBe("1");
    const again = await mount({ total: 26, goal: 25 });
    expect(again.container.textContent).toBe("");
  });

  it("survives storage that throws", async () => {
    stubStorage({
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("full");
      },
    });
    const { container } = await mount({ total: 30, goal: 25 });
    expect(container.textContent).toContain("Goal reached");
    await act(async () => container.querySelector("button")!.click());
  });

  it("animates in by default and holds still under prefers-reduced-motion", async () => {
    const full = await mount({ total: 26, goal: 25 });
    expect(full.container.querySelector("[data-motion='full']")?.className).toContain("motion-reveal");
    stubMatchMedia(true);
    const reduced = await mount({ total: 26, goal: 25 });
    const card = reduced.container.querySelector("[data-motion='reduced']");
    expect(card).not.toBeNull();
    expect(card!.className).not.toContain("motion-reveal");
  });

  it("renders nothing on the server, so seen devices never flash it", () => {
    expect(renderToStaticMarkup(createElement(GoalCelebration, { total: 30, goal: 25 }))).toBe("");
  });
});
