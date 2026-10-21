import { describe, expect, it } from "vitest";
import { shiftDateKey, shiftDayLong, shiftDayShort, shiftDayTitle, shiftTimeRange } from "../planner-format";

// 2026-09-04 03:30 UTC is still Thu Sep 3, 8:30 PM at the school (PDT).
const LATE = "2026-09-04T03:30:00Z";
const LATE_END = "2026-09-04T04:30:00Z";

describe("planner school-timezone formatting", () => {
  it("uses the school day, not the runtime day", () => {
    expect(shiftDayLong(LATE)).toBe("Thu, Sep 3, 2026");
    expect(shiftDayShort(LATE)).toBe("Sep 3");
    expect(shiftDayTitle(LATE)).toBe("Thu, Sep 3");
    expect(shiftDateKey(LATE)).toBe("2026-09-03");
    expect(shiftTimeRange(LATE, LATE_END)).toBe("8:30 PM–9:30 PM");
  });
});
