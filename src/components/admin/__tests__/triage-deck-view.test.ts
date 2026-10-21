import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decisionRing, liveDecision } from "../use-card-gestures";
import { applyDeferredOrder } from "../use-triage-queue";

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const card = (id: string) => ({ id }) as never;

describe("decision colours are Daisy tokens", () => {
  it("maps every decision to a css variable, never rgb", () => {
    for (const d of ["yes", "no", "remind_later", "defer"] as const) {
      expect(decisionRing(d)).toMatch(/^var\(--[a-z-]+\)$/);
    }
  });
  it("picks the live decision from leaving or drag direction", () => {
    expect(liveDecision(null, 0, 0)).toBeNull();
    expect(liveDecision(null, 5, 0)).toBe("yes");
    expect(liveDecision(null, -5, 0)).toBe("no");
    expect(liveDecision(null, 0, -5)).toBe("remind_later");
    expect(liveDecision(null, 0, 5)).toBe("defer");
    expect(liveDecision("no", 5, 0)).toBe("no");
  });
});

describe("applyDeferredOrder", () => {
  it("moves deferred cards to the back in deferral order", () => {
    const out = applyDeferredOrder([card("a"), card("b"), card("c")], ["a"]);
    expect(out.map((c: { id: string }) => c.id)).toEqual(["b", "c", "a"]);
  });
});

describe("triage-deck.tsx is a thin view", () => {
  const src = read("triage-deck.tsx");
  it("uses both hooks, is short, and has no rgb/amber/blue", () => {
    expect(src).toContain("useTriageQueue");
    expect(src).toContain("useCardGestures");
    expect(src.split("\n").length).toBeLessThan(330);
    expect(src).not.toMatch(/rgba?\(|amber-|blue-/);
  });
  it("lays actions out 2x2 with 44px targets", () => {
    expect(src).toContain("grid-cols-2");
    expect(src).toContain("min-h-11");
  });
  it("undoes through runRevert", () => {
    expect(read("use-triage-queue.ts")).toContain("runRevert");
  });
});
