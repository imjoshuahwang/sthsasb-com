import { describe, expect, it } from "vitest";
import { createSlidingWindowLimiter } from "../rate-limit";

describe("createSlidingWindowLimiter", () => {
  it("allows up to the limit per key inside the window, then blocks", () => {
    const now = 0;
    const l = createSlidingWindowLimiter({ limit: 3, windowMs: 1000, now: () => now });
    expect([l.hit("a"), l.hit("a"), l.hit("a"), l.hit("a")]).toEqual([true, true, true, false]);
    expect(l.hit("b")).toBe(true);
  });

  it("frees slots as hits age out of the window", () => {
    let now = 0;
    const l = createSlidingWindowLimiter({ limit: 2, windowMs: 1000, now: () => now });
    l.hit("a");
    now = 500;
    l.hit("a");
    expect(l.hit("a")).toBe(false);
    now = 1001;
    expect(l.hit("a")).toBe(true);
    expect(l.hit("a")).toBe(false);
  });

  it("reset clears every key", () => {
    const l = createSlidingWindowLimiter({ limit: 1, windowMs: 1000 });
    l.hit("a");
    l.reset();
    expect(l.hit("a")).toBe(true);
  });
});
