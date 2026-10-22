import { describe, expect, it } from "vitest";
import {
  ATTENDANCE_BUTTON_CLASS,
  attendanceGate,
} from "../attendance-row";

describe("attendance row", () => {
  it("keeps the tap target at 44px (min-h-11) on every width", () => {
    expect(ATTENDANCE_BUTTON_CLASS).toContain("min-h-11");
    expect(ATTENDANCE_BUTTON_CLASS).toContain("min-w-11");
  });

  it("gates attendance: waitlisted unticked and pending are locked", () => {
    const base = { slot: "confirmed" as const, attended: null, pending: false };
    expect(attendanceGate(base).disabled).toBe(false);
    expect(attendanceGate({ ...base, slot: "waitlist" }).disabled).toBe(true);
    expect(attendanceGate({ ...base, slot: "waitlist" }).reason).toMatch(/Waitlisted/);
    // an already-ticked waitlist row stays clickable so a mistake can be undone
    expect(attendanceGate({ ...base, slot: "waitlist", attended: true }).disabled).toBe(false);
    expect(attendanceGate({ ...base, pending: true }).disabled).toBe(true);
  });
});
