import { describe, expect, it } from "vitest";
import { formatMessageTimestamp } from "../opportunity-message-banner";

describe("opportunity message timestamps", () => {
  // Instants are UTC so the result cannot depend on the runner's zone; the
  // labels are school time (America/Los_Angeles).
  it("labels timestamps in school time without adding date-fns to the client module", () => {
    expect(formatMessageTimestamp("2026-09-15T15:05:00.000Z")).toBe("Sep 15, 8:05 AM"); // PDT
    expect(formatMessageTimestamp("2027-01-01T07:45:00.000Z")).toBe("Dec 31, 11:45 PM"); // PST
  });
});
