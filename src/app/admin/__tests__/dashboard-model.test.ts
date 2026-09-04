import { describe, expect, it } from "vitest";
import { rankContributors, upcomingState, upcomingUrgency } from "../dashboard-model";
import { formatAuditTimestamp } from "../dashboard-audit-time";
import type { OpportunityWithCounts, StudentSummary } from "@/lib/types";

function student(name: string, totalHours: number): StudentSummary {
  return { email: `${name.toLowerCase().replaceAll(" ", ".")}@students.esuhsd.org`, name, totalHours, gradeLevel: 11 };
}

function opportunity(overrides: Partial<OpportunityWithCounts> = {}): OpportunityWithCounts {
  return {
    id: "poster-crew",
    eventId: "spirit-week",
    title: "Poster crew",
    description: "Hang posters",
    location: "ASB room",
    category: "Events",
    startsAt: "2026-09-04T22:00:00.000Z",
    endsAt: "2026-09-05T00:00:00.000Z",
    capacity: 4,
    hoursValue: 2,
    bonusHours: 0,
    color: "#123456",
    status: "open",
    createdBy: "advisor@esuhsd.org",
    createdAt: "2026-09-01T00:00:00.000Z",
    seriesId: null,
    confirmedCount: 2,
    waitlistCount: 0,
    spotsLeft: 2,
    ...overrides,
  };
}

describe("dashboard model", () => {
  it("uses competition ranks for ties while keeping public leaderboard ordering", () => {
    expect(rankContributors([
      student("Zoe Bell", 3),
      student("Ari Chen", 5),
      student("Bea Diaz", 5),
      student("Cal Evans", 2),
      student("Dee Fox", 0),
    ], (name) => name)).toEqual([
      expect.objectContaining({ fullName: "Ari Chen", hours: 5, rank: 1, tied: true }),
      expect.objectContaining({ fullName: "Bea Diaz", hours: 5, rank: 1, tied: true }),
      expect.objectContaining({ fullName: "Zoe Bell", hours: 3, rank: 3, tied: false }),
      expect.objectContaining({ fullName: "Cal Evans", hours: 2, rank: 4, tied: false }),
    ]);
  });

  it("distinguishes open, full, waitlisted, unstaffed, and closed events", () => {
    const now = new Date("2026-09-03T19:00:00.000Z");
    expect(upcomingState(opportunity(), now)).toMatchObject({ label: "Open", detail: "2 spots left", filledPercent: 50, urgency: "Tomorrow" });
    expect(upcomingState(opportunity({ confirmedCount: 4, spotsLeft: 0 }), now)).toMatchObject({ label: "Full", detail: "Waitlist open", filledPercent: 100 });
    expect(upcomingState(opportunity({ confirmedCount: 4, spotsLeft: 0, waitlistCount: 2 }), now)).toMatchObject({ label: "Waitlisted", detail: "2 students waiting", capacityLabel: "4/4 confirmed · 2 waitlisted" });
    expect(upcomingState(opportunity({ confirmedCount: 0, spotsLeft: 4 }), now)).toMatchObject({ label: "Unstaffed", detail: "Needs its first student" });
    expect(upcomingState(opportunity({ status: "closed" }), now)).toMatchObject({ label: "Closed", detail: "Signups are closed" });
  });

  it("bases urgency on the school civil date", () => {
    const now = new Date("2026-09-03T19:00:00.000Z");
    expect(upcomingUrgency("2026-09-03", now)).toBe("Today");
    expect(upcomingUrgency("2026-09-04", now)).toBe("Tomorrow");
    expect(upcomingUrgency("2026-09-07", now)).toBe("This week");
    expect(upcomingUrgency("2026-09-12", now)).toBe("Sat, Sep 12");

  });

  it("formats exact audit time in the supplied viewer zone, not the server zone", () => {
    const at = "2026-09-03T18:55:00.000Z";
    const now = new Date("2026-09-03T19:00:00.000Z");
    const utc = formatAuditTimestamp(at, now, "UTC");
    const newYork = formatAuditTimestamp(at, now, "America/New_York");

    expect(utc.relative).toBe("5 minutes ago");
    expect(newYork.relative).toBe("5 minutes ago");
    expect(utc.exact).toContain("6:55:00 PM UTC");
    expect(newYork.exact).toContain("2:55:00 PM EDT");
    expect(newYork.exact).not.toBe(utc.exact);
  });
});
