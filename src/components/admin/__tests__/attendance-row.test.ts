import { describe, expect, it } from "vitest";
import {
  ATTENDANCE_BUTTON_CLASS,
  attendanceGate,
  attendanceTone,
} from "../attendance-row";

describe("attendance row", () => {
  it("keeps the tap target at 44px (min-h-11) on every width", () => {
    expect(ATTENDANCE_BUTTON_CLASS).toContain("min-h-11");
    expect(ATTENDANCE_BUTTON_CLASS).toContain("min-w-11");
  });

  it("gates attendance: waitlisted unticked, demo and pending are locked", () => {
    const base = { slot: "confirmed" as const, attended: null, demoMode: false, pending: false };
    expect(attendanceGate(base).disabled).toBe(false);
    expect(attendanceGate({ ...base, slot: "waitlist" }).disabled).toBe(true);
    expect(attendanceGate({ ...base, slot: "waitlist" }).reason).toMatch(/Waitlisted/);
    // an already-ticked waitlist row stays clickable so a mistake can be undone
    expect(attendanceGate({ ...base, slot: "waitlist", attended: true }).disabled).toBe(false);
    expect(attendanceGate({ ...base, demoMode: true }).disabled).toBe(true);
    expect(attendanceGate({ ...base, pending: true }).disabled).toBe(true);
  });

  it("maps feedback to a tone instead of sniffing message text", () => {
    expect(attendanceTone(null, false)).toBe("idle");
    expect(attendanceTone(null, true)).toBe("saving");
    expect(attendanceTone({ tone: "success", message: "ok" }, false)).toBe("success");
    expect(attendanceTone({ tone: "error", message: "Try again" }, false)).toBe("error");
  });
});
