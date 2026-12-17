import { describe, expect, it, vi } from "vitest";
import { loadToday } from "../today";
import type { DataAPI } from "../api";

const day = "2026-10-12";
const shift = {
  id: "shift-1", title: "Lunch setup", startsAt: "2026-10-12T19:00:00Z", endsAt: "2026-10-12T20:00:00Z",
  location: "Quad", roleLabel: "Greeter", capacity: 4, confirmedCount: 2, status: "open", eventId: "event-1",
};

function reads(overrides: Record<string, unknown> = {}) {
  return {
    getSchoolDay: vi.fn().mockResolvedValue({ day, dayType: "regular", note: null }),
    listLtaSlots: vi.fn().mockResolvedValue([{ date: day, tableId: "table-1" }]),
    listTables: vi.fn().mockResolvedValue([{ id: "table-1", name: "Blue", members: [{ name: "Alex" }] }]),
    listOpportunities: vi.fn().mockResolvedValue([shift]),
    listCrews: vi.fn().mockResolvedValue([]),
    listCrewPractices: vi.fn().mockResolvedValue([]),
    ...overrides,
  } as unknown as DataAPI;
}

describe("today board", () => {
  it("uses the Pacific date at 17:30 and lists its LTA, crews, and shifts", async () => {
    const db = reads({
      listCrews: vi.fn().mockResolvedValue([{ id: "crew-1", name: "Poster crew", eventId: "crew-event" }]),
      listCrewPractices: vi.fn().mockResolvedValue([{ opportunityId: "practice-1", startsAt: "2026-10-12T19:30:00Z", endsAt: "2026-10-12T20:00:00Z", spot: "Room 803" }]),
    });
    const board = await loadToday(db, new Date("2026-10-13T00:30:00Z"));
    expect(board.day).toBe(day);
    expect(db.getSchoolDay).toHaveBeenCalledWith(day);
    expect(board.lta).toEqual({ name: "Blue", memberNames: ["Alex"] });
    expect(board.crews).toEqual([{ id: "crew-1", name: "Poster crew", startsAt: "2026-10-12T19:30:00Z", spot: "Room 803" }]);
    expect(board.shifts).toEqual([{ id: "shift-1", title: "Lunch setup", roleLabel: "Greeter", startsAt: shift.startsAt, endsAt: shift.endsAt, location: "Quad", capacity: 4, confirmedCount: 2, status: "open" }]);
  });

  it.each(["minimum", "no_school"])("suppresses LTA on a %s day and keeps its note", async (dayType) => {
    const db = reads({ getSchoolDay: vi.fn().mockResolvedValue({ day, dayType, note: "Assembly schedule" }) });
    const board = await loadToday(db, new Date("2026-10-13T00:30:00Z"));
    expect(board.lta).toBeNull();
    expect(board.dayType).toBe(dayType);
    expect(board.note).toBe("Assembly schedule");
  });

  it("returns an empty board when nothing is scheduled", async () => {
    const board = await loadToday(reads({ listLtaSlots: vi.fn().mockResolvedValue([]), listOpportunities: vi.fn().mockResolvedValue([]) }), new Date("2026-10-13T00:30:00Z"));
    expect(board.lta).toBeNull();
    expect(board.shifts).toEqual([]);
    expect(board.crews).toEqual([]);
  });
});
