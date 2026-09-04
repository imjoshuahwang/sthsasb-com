import { describe, expect, it } from "vitest";
import {
  ANNOUNCEMENT_MAX_LENGTH,
  announcementExpiryText,
  todayForDateInput,
  validateAnnouncement,
} from "../announcements-model";

describe("announcement form feedback", () => {
  const today = new Date(2026, 8, 3, 9);

  it("uses a local civil date for the date input", () => {
    expect(todayForDateInput(today)).toBe("2026-09-03");
  });

  it("uses the Santa Teresa school date when UTC has already crossed midnight", () => {
    const utcNextDay = new Date("2026-09-04T02:30:00.000Z");

    expect(utcNextDay.toISOString().slice(0, 10)).toBe("2026-09-04");
    expect(todayForDateInput(utcNextDay)).toBe("2026-09-03");
  });

  it("rejects missing, overlong, and expired announcements before mutation", () => {
    expect(validateAnnouncement("   ", "", today).error).toMatch(/Enter an announcement/);
    expect(validateAnnouncement("a".repeat(ANNOUNCEMENT_MAX_LENGTH + 1), "", today).error).toMatch(/280/);
    expect(validateAnnouncement("Meeting today", "2026-09-02", today).error).toMatch(/future expiry/);
  });

  it("keeps a same-day expiry valid and labels the saved expiry in local time", () => {
    expect(validateAnnouncement("Meeting today", "2026-09-03", today)).toEqual({ text: "Meeting today" });
    expect(announcementExpiryText("2026-09-03")).toMatch(/Expires after/);
  });
});
