import { format } from "date-fns";
import { describe, expect, it } from "vitest";
import { formatMessageTimestamp } from "../opportunity-message-banner";

describe("opportunity message timestamps", () => {
  it("matches the previous date-fns label without adding date-fns to the client module", () => {
    const timestamps = [
      new Date(2026, 8, 15, 8, 5),
      new Date(2026, 11, 31, 23, 45),
    ];

    for (const timestamp of timestamps) {
      expect(formatMessageTimestamp(timestamp.toISOString())).toBe(
        format(timestamp, "MMM d, h:mm a"),
      );
    }
  });
});
