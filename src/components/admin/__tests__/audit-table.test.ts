import { describe, expect, it } from "vitest";
import { auditTimeLabel } from "../audit-table";

describe("auditTimeLabel", () => {
  it("uses relative local time by default and keeps a precise local tooltip value", () => {
    const label = auditTimeLabel("2026-09-03T23:59:30.000Z", new Date("2026-09-04T00:00:00.000Z"));

    expect(label.relative).toBe("30 seconds ago");
    expect(label.exact).toMatch(/^Sep 3, 2026, /);
    expect(label.exact).toMatch(/(GMT|UTC|[A-Z]{2,4})/);
  });
});
