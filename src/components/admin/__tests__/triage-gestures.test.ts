import { describe, expect, it } from "vitest";
import { gestureHints } from "../triage-gestures";

describe("gestureHints", () => {
  it("speaks touch on touch devices", () => {
    const text = gestureHints(false).map((g) => g.hint).join(" ");
    expect(text).toMatch(/tap/i);
    expect(text).not.toMatch(/click|right-click|arrow key/i);
    expect(text).not.toMatch(/tap the card/i);
  });
  it("speaks mouse and keyboard where hover exists", () => {
    const text = gestureHints(true).map((g) => g.hint).join(" ");
    expect(text).toMatch(/click/i);
    expect(text).not.toMatch(/click the card/i);
  });
  it("always covers the four decisions", () => {
    expect(gestureHints(false).map((g) => g.label)).toEqual(["Confirm", "Dismiss", "Snooze", "Skip"]);
  });
});
