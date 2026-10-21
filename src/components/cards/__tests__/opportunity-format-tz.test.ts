import { afterEach, describe, expect, it } from "vitest";
import { formatOpportunityWhen, formatShiftDayTime } from "../opportunity-format";
import { announcementExpiryText } from "@/components/admin/announcements-model";
import { formatMessageTimestamp } from "@/components/student/opportunity-message-banner";

// Event times are school time (America/Los_Angeles) no matter what zone the
// server or browser runs in; otherwise React hydration (#418) mismatches.
const ZONES = ["UTC", "America/Los_Angeles", "Asia/Tokyo"];
const originalTz = process.env.TZ;

afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

function inEachZone(fn: () => string): string[] {
  return ZONES.map((zone) => {
    process.env.TZ = zone;
    return fn();
  });
}

describe("school-time formatting", () => {
  it("formats the same text in every runtime zone", () => {
    // 2026-08-26T01:40Z is Tue Aug 25 6:40 PM Pacific, but Aug 26 in UTC/Tokyo.
    const outputs = inEachZone(() => formatOpportunityWhen("2026-08-26T01:40:00Z", "2026-08-26T03:30:00Z"));
    expect(new Set(outputs).size).toBe(1);
    expect(outputs[0]).toBe("Tue, Aug 25 · 6:40 PM–8:30 PM");
    expect(inEachZone(() => formatShiftDayTime("2026-08-26T01:40:00Z"))[0]).toBe("Tue, Aug 25 · 6:40 PM");
    expect(inEachZone(() => formatMessageTimestamp("2026-08-26T01:40:00Z"))).toEqual(Array(3).fill("Aug 25, 6:40 PM"));
    expect(inEachZone(() => announcementExpiryText("2026-08-25"))).toEqual(Array(3).fill("Expires after Aug 25, 2026"));
  });

  it("decides same-day in school time, not runtime time", () => {
    // 6:00 PM and 9:30 PM Pacific Aug 25 are Aug 26 in UTC: still one school day.
    const same = inEachZone(() => formatOpportunityWhen("2026-08-26T01:00:00Z", "2026-08-26T04:30:00Z"));
    expect(same[0]).toBe("Tue, Aug 25 · 6:00 PM–9:30 PM");
    expect(new Set(same).size).toBe(1);
    // 11 PM to 1 AM Pacific the next day is a two-date span.
    const span = inEachZone(() => formatOpportunityWhen("2026-08-26T06:00:00Z", "2026-08-26T08:00:00Z"));
    expect(span[0]).toBe("Tue, Aug 25 · 11:00 PM – Wed, Aug 26, 1:00 AM");
    expect(new Set(span).size).toBe(1);
  });
});
