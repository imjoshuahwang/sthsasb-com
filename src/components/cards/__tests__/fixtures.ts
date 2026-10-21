import type { OpportunityWithCounts, ResolvedSignup } from "@/lib/types";

export function opp(over: Partial<OpportunityWithCounts> = {}): OpportunityWithCounts {
  return {
    id: "o1",
    eventId: "e1",
    title: "Library shelving",
    description: "Shelve books.",
    location: "Room 101",
    category: "Service",
    startsAt: "2099-09-15T22:00:00.000Z",
    endsAt: "2099-09-16T00:00:00.000Z",
    capacity: 8,
    hoursValue: 2,
    bonusHours: 0,
    color: "#123456",
    imageUrl: null,
    status: "open",
    createdBy: "advisor@example.com",
    createdAt: "2026-09-01T00:00:00.000Z",
    confirmedCount: 0,
    waitlistCount: 0,
    spotsLeft: 8,
    ...over,
  } as OpportunityWithCounts;
}

export const mySignup = { id: "s1", opportunityId: "o1", slot: "confirmed", position: 0 } as unknown as ResolvedSignup;
