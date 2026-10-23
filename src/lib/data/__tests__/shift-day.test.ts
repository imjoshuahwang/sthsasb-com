import { describe, expect, it } from "vitest";
import { generateShiftDay } from "../core/shift-day";
import { mockDb } from "../mock";
import { supabaseDb, setClientForTests } from "../supabase";
import { createFakeSupabase } from "./fake-supabase";

describe("generateShiftDay", () => {
  it("splits four school hours into eight half-hour shifts with four spots each", () => {
    const slots = generateShiftDay({ date: "2026-10-06", start: "10:00", end: "14:00", slotMinutes: 30, capacity: 4, remainder: "drop" });
    expect(slots).toHaveLength(8);
    expect(slots[0]).toMatchObject({ startTime: "10:00", endTime: "10:30", capacity: 4, startsAt: "2026-10-06T17:00:00.000Z" });
    expect(slots[7]).toMatchObject({ startTime: "13:30", endTime: "14:00", capacity: 4, endsAt: "2026-10-06T21:00:00.000Z" });
  });

  it("drops or shortens the remainder only by explicit choice", () => {
    const base = { date: "2026-10-06", start: "10:00", end: "11:10", slotMinutes: 30, capacity: 4 } as const;
    expect(generateShiftDay({ ...base, remainder: "drop" }).map((s) => s.endTime)).toEqual(["10:30", "11:00"]);
    expect(generateShiftDay({ ...base, remainder: "shorten" }).map((s) => s.durationMinutes)).toEqual([30, 30, 10]);
  });

  it("rejects a backwards range and a slot crossing midnight", () => {
    expect(() => generateShiftDay({ date: "2026-10-06", start: "14:00", end: "10:00", slotMinutes: 30, capacity: 4, remainder: "drop" })).toThrow(/after start/);
    expect(() => generateShiftDay({ date: "2026-10-06", start: "23:30", end: "00:30", slotMinutes: 30, capacity: 4, remainder: "shorten" })).toThrow(/same school day/);
  });
});

const input = {
  event: { name: "Fair", welcomeMessage: "", category: "Service", defaultLocation: "Gym", color: "#123456", createdBy: "advisor" },
  template: { title: "Fair", description: "Help", location: "Gym", startTime: "10:00", durationMinutes: 30, capacity: 4, hoursValue: 0.5, bonusHours: 0 },
  day: { date: "2026-10-06", start: "10:00", end: "14:00", slotMinutes: 30, capacity: 4, remainder: "drop" as const },
  status: "draft" as const,
  actor: "advisor",
  eligibleGrades: [9, 10],
};

describe("shift day creation on both backends", () => {
  it("mock commits eight editable series and matching shifts", async () => {
    delete (globalThis as { __asbStore?: unknown }).__asbStore;
    const plan = await mockDb.createShiftDay(input);
    expect(plan.series).toHaveLength(8);
    expect(plan.shifts).toHaveLength(8);
    expect(plan.shifts.map((s) => s.startsAt)).toEqual(generateShiftDay(input.day).map((s) => s.startsAt));
    expect(plan.shifts.every((s) => s.capacity === 4 && s.seriesId)).toBe(true);
    expect(plan.shifts.map((s) => s.eligibleGrades)).toEqual(Array(8).fill([9, 10]));
  });

  it("rejects invalid input before either backend writes", async () => {
    delete (globalThis as { __asbStore?: unknown }).__asbStore;
    const before = (await mockDb.listEventPlans({ includeHidden: true })).length;
    const invalid = { ...input, day: { ...input.day, end: "09:00" } };
    await expect(mockDb.createShiftDay(invalid)).rejects.toThrow(/after start/);
    expect((await mockDb.listEventPlans({ includeHidden: true })).length).toBe(before);
    const fake = createFakeSupabase();
    setClientForTests(fake.client);
    try {
      await expect(supabaseDb.createShiftDay(invalid)).rejects.toThrow(/after start/);
      expect(fake.calls).toHaveLength(0);
    } finally {
      setClientForTests(null);
    }
  });

  it("supabase sends every generated slot through one transactional RPC", async () => {
    const fake = createFakeSupabase();
    setClientForTests(fake.client);
    const slots = generateShiftDay(input.day);
    fake.respondWith((call) => {
      if (call.table === "create_shift_day") return { data: "event-1" };
      if (call.table === "opportunity_events") return { data: [{ id: "event-1", name: "Fair", welcome_message: "", category: "Service", default_location: "Gym", color: "#123456", created_by: "advisor", created_at: "2026-10-01T00:00:00Z" }] };
      if (call.table === "opportunity_series") return { data: slots.map((slot, index) => ({ id: `series-${index}`, event_id: "event-1", title: "Fair", description: "Help", location: "Gym", start_time: slot.startTime, duration_minutes: slot.durationMinutes, capacity: 4, hours_value: slot.durationMinutes / 60, bonus_hours: 0, schedule: { kind: "dates", dates: [slot.date] }, created_by: "advisor", created_at: "2026-10-01T00:00:00Z" })) };
      if (call.table === "opportunities") return { data: slots.map((slot, index) => ({ id: `shift-${index}`, event_id: "event-1", series_id: `series-${index}`, title: "Fair", description: "Help", location: "Gym", category: "Service", starts_at: slot.startsAt, ends_at: slot.endsAt, capacity: 4, hours_value: slot.durationMinutes / 60, bonus_hours: 0, eligible_grades: [9, 10], color: "#123456", image_url: null, status: "draft", publish_at: null, created_by: "advisor", created_at: "2026-10-01T00:00:00Z" })) };
      return undefined;
    });
    try {
      const plan = await supabaseDb.createShiftDay(input);
      expect(plan.series).toHaveLength(8);
      expect(plan.shifts.map((s) => ({ startsAt: s.startsAt, endsAt: s.endsAt, capacity: s.capacity, eligibleGrades: s.eligibleGrades }))).toEqual(slots.map((slot) => ({ startsAt: slot.startsAt, endsAt: slot.endsAt, capacity: slot.capacity, eligibleGrades: [9, 10] })));
      expect(fake.on("create_shift_day")).toHaveLength(1);
      const write = fake.on("create_shift_day")[0].payload as { p_slots: { starts_at: string }[]; p_eligible_grades: number[] };
      expect(write.p_eligible_grades).toEqual([9, 10]);
      expect(write.p_slots).toHaveLength(8);
      expect(write.p_slots.map((s) => s.starts_at)).toEqual(generateShiftDay(input.day).map((s) => s.startsAt));
      expect(fake.calls.filter((call) => call.op === "insert")).toHaveLength(0);
    } finally {
      setClientForTests(null);
    }
  });
});
