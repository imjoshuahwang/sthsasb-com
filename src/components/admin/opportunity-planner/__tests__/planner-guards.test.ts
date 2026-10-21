import { describe, expect, it } from "vitest";
import { emptyDraft } from "../planner-model";
import {
  deleteShiftWarning, isDraftDirty, numericErrors, statusChangeNeedsConfirm, nextHint,
} from "../planner-guards";

describe("planner guards", () => {
  it("flags a draft as dirty only once it differs from the empty one", () => {
    expect(isDraftDirty(emptyDraft("2026-09-03"), "2026-09-03")).toBe(false);
    expect(isDraftDirty({ ...emptyDraft("2026-09-03"), name: "x" }, "2026-09-03")).toBe(true);
  });

  it("validates numeric fields", () => {
    const d = emptyDraft("2026-09-03");
    expect(numericErrors(d)).toEqual({});
    expect(numericErrors({ ...d, capacity: 0 }).capacity).toMatch(/at least 1/);
    expect(numericErrors({ ...d, capacity: 2.5 }).capacity).toMatch(/whole/);
    expect(numericErrors({ ...d, durationMinutes: NaN }).durationMinutes).toBeDefined();
    expect(numericErrors({ ...d, hoursValue: -1 }).hoursValue).toMatch(/negative/);
    expect(numericErrors({ ...d, bonusHours: -1 }).bonusHours).toMatch(/negative/);
  });

  it("confirms closing or archiving a shift that has signups", () => {
    expect(statusChangeNeedsConfirm("open", "closed", 3)).toBe(true);
    expect(statusChangeNeedsConfirm("open", "archived", 0)).toBe(false);
    expect(statusChangeNeedsConfirm("draft", "open", 3)).toBe(false);
    expect(statusChangeNeedsConfirm("open", "open", 3)).toBe(false);
  });

  it("says how many signups a shift delete takes with it", () => {
    expect(deleteShiftWarning(0, 0)).toMatch(/no one/i);
    expect(deleteShiftWarning(2, 1)).toContain("2 confirmed");
    expect(deleteShiftWarning(2, 1)).toContain("1 on the waitlist");
  });

  it("tells the organizer why Next is disabled", () => {
    expect(nextHint(0, false, null)).toMatch(/name/i);
    expect(nextHint(0, true, null)).toBeNull();
    expect(nextHint(1, true, "Pick at least one date.")).toBe("Pick at least one date.");
  });
});
