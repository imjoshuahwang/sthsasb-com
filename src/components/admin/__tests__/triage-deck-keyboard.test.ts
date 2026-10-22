import { describe, expect, it } from "vitest";
import { isTriageCardInteractive, triageFocusTarget, triageShortcutDecision } from "../triage-deck";

const focusedCard = { focusedCard: true };

describe("triage keyboard decision scope", () => {
  it("maps each documented Arrow key only while the triage card is focused", () => {
    expect(triageShortcutDecision("ArrowRight", focusedCard)).toBe("yes");
    expect(triageShortcutDecision("ArrowLeft", focusedCard)).toBe("no");
    expect(triageShortcutDecision("ArrowUp", focusedCard)).toBe("remind_later");
    expect(triageShortcutDecision("ArrowDown", focusedCard)).toBe("defer");
  });

  it("ignores arrows outside the card, in text entry, buttons, dialogs, and with modifiers or repeats", () => {
    for (const context of [
      { focusedCard: false },
      { focusedCard: true, isTextEntry: true },
      { focusedCard: true, isButton: true },
      { focusedCard: true, isDialog: true },
      { focusedCard: true, hasModifier: true },
      { focusedCard: true, repeat: true },
    ]) {
      expect(triageShortcutDecision("ArrowRight", context)).toBeNull();
    }
  });

  it("does not decide, prevent the native key, or move focus during IME composition", () => {
    for (const key of ["ArrowRight", "Enter", " "]) {
      expect(triageShortcutDecision(key, { focusedCard: true, isComposing: true })).toBeNull();
    }
  });

  it("keeps the primary card action keyboard-operable without intercepting explicit buttons", () => {
    expect(triageShortcutDecision("Enter", focusedCard)).toBe("yes");
    expect(triageShortcutDecision(" ", focusedCard)).toBe("yes");
    expect(triageShortcutDecision("Enter", { focusedCard: true, isButton: true })).toBeNull();
  });

  it("moves focus to the next card or the empty state after a decision", () => {
    expect(triageFocusTarget(true, false)).toBe("card");
    expect(triageFocusTarget(false, false)).toBe("empty");
    expect(triageFocusTarget(false, true)).toBeNull();
  });

  it("keeps the top card available to existing pointer gestures until it exits", () => {
    expect(isTriageCardInteractive(true, false)).toBe(true);
    expect(isTriageCardInteractive(true, true)).toBe(false);
    expect(isTriageCardInteractive(false, false)).toBe(false);
  });

  it("never approves on Enter or Space", () => {
    for (const key of ["Enter", " "]) {
      expect(triageShortcutDecision(key, { focusedCard: true })).toBeNull();
    }
  });

  it("approves on the A key", () => {
    expect(triageShortcutDecision("a", { focusedCard: true })).toBe("yes");
    expect(triageShortcutDecision("A", { focusedCard: true })).toBe("yes");
    expect(triageShortcutDecision("a", { focusedCard: true, hasModifier: true })).toBeNull();
  });
});
