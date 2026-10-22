import { afterEach, describe, expect, it } from "vitest";
import { auditTimeLabel } from "@/app/admin/audit/audit-time";

const originalTz = process.env.TZ;
afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe("auditTimeLabel", () => {
  it("renders school time (Pacific) in every runtime zone", () => {
    const outputs = ["UTC", "America/Los_Angeles", "Asia/Tokyo"].map((zone) => {
      process.env.TZ = zone;
      return auditTimeLabel("2026-09-03T23:59:30.000Z", new Date("2026-09-04T00:00:00.000Z"));
    });

    for (const label of outputs) {
      expect(label.relative).toBe("30 seconds ago");
      expect(label.exact).toBe("Sep 3, 2026, 4:59:30 PM PDT");
    }
  });
});
