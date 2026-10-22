import { describe, expect, it } from "vitest";
import type { OpportunityWithCounts } from "@/lib/types";
import { groupByEvent } from "../opportunity-board";
import { formatOpportunityWhen, formatShiftDayTime } from "../opportunity-format";

function opportunity(
  id: string,
  eventId: string,
  startsAt: string,
): OpportunityWithCounts {
  return {
    id,
    eventId,
    startsAt,
    endsAt: new Date(new Date(startsAt).getTime() + 2 * 60 * 60 * 1000).toISOString(),
    title: `Shift ${id}`,
    description: "Help with the event.",
    location: "Room 803",
    category: "Events",
    capacity: 10,
    hoursValue: 2,
    bonusHours: 0,
    color: "#123456",
    status: "open",
    createdBy: "advisor@example.com",
    createdAt: "2026-09-01T00:00:00.000Z",
    confirmedCount: 0,
    waitlistCount: 0,
    spotsLeft: 10,
  };
}

describe("opportunity date formatting without date-fns in the client module", () => {
  // Instants are written in UTC so the test does not depend on the runner's
  // zone; the expected text is school time (America/Los_Angeles, PDT = UTC-7).
  it("formats a same-day shift in school time", () => {
    const startsAt = "2026-09-15T22:40:00.000Z"; // 3:40 PM PDT
    const endsAt = "2026-09-16T00:30:00.000Z"; // 5:30 PM PDT, still Sep 15 at school

    expect(formatOpportunityWhen(startsAt, endsAt)).toBe("Tue, Sep 15 · 3:40 PM–5:30 PM");
    expect(formatShiftDayTime(startsAt)).toBe("Tue, Sep 15 · 3:40 PM");
  });

  it("formats a shift that crosses midnight in school time", () => {
    const startsAt = "2026-09-16T06:30:00.000Z"; // 11:30 PM PDT Sep 15
    const endsAt = "2026-09-16T08:15:00.000Z"; // 1:15 AM PDT Sep 16

    expect(formatOpportunityWhen(startsAt, endsAt)).toBe(
      "Tue, Sep 15 · 11:30 PM – Wed, Sep 16, 1:15 AM",
    );
  });
});

describe("event grouping", () => {
  it("keeps singleton shifts as standalone cells in input order", () => {
    const first = opportunity("one", "event-one", "2026-09-15T22:00:00.000Z");
    const second = opportunity("two", "event-two", "2026-09-16T22:00:00.000Z");

    expect(groupByEvent([first, second])).toEqual([
      { kind: "shift", opportunity: first },
      { kind: "shift", opportunity: second },
    ]);
  });

  it("emits a multi-shift event once where its first shift appeared", () => {
    const firstEventShift = opportunity("event-a-1", "event-a", "2026-09-15T22:00:00.000Z");
    const singleton = opportunity("single", "event-b", "2026-09-16T22:00:00.000Z");
    const secondEventShift = opportunity("event-a-2", "event-a", "2026-09-17T22:00:00.000Z");

    expect(groupByEvent([firstEventShift, singleton, secondEventShift])).toEqual([
      {
        kind: "event",
        eventId: "event-a",
        shifts: [firstEventShift, secondEventShift],
      },
      { kind: "shift", opportunity: singleton },
    ]);
  });

  it("preserves first-seen event order and the shift order within each event", () => {
    const a1 = opportunity("a-1", "event-a", "2026-09-15T22:00:00.000Z");
    const b1 = opportunity("b-1", "event-b", "2026-09-16T22:00:00.000Z");
    const a2 = opportunity("a-2", "event-a", "2026-09-17T22:00:00.000Z");
    const b2 = opportunity("b-2", "event-b", "2026-09-18T22:00:00.000Z");

    expect(groupByEvent([a1, b1, a2, b2])).toEqual([
      { kind: "event", eventId: "event-a", shifts: [a1, a2] },
      { kind: "event", eventId: "event-b", shifts: [b1, b2] },
    ]);
  });
});
