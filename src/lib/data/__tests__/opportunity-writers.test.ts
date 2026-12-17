import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { supabaseDb, setClientForTests } from "../supabase";
import { OPPORTUNITY_WRITE_COLUMNS, shiftInsert } from "../supabase/shifts";
import { createFakeSupabase, type RecordedCall } from "./fake-supabase";

vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T12:00:00Z") });

const fake = createFakeSupabase();
const ALLOWED = new Set<string>(OPPORTUNITY_WRITE_COLUMNS);
const COUNTER_AND_SLOT_COLUMNS = ["confirmed_count", "slot", "seq", "shift_range", "overlap_exempt"];
const CHECK_FAILURE = { code: "23514", message: 'new row for relation "opportunities" violates check constraint "opportunities_confirmed_count_check"' };

/** Every row of every insert/update payload sent to `opportunities`. */
function opportunityPayloads(): Record<string, unknown>[] {
  return fake.calls
    .filter((c: RecordedCall) => c.kind === "from" && c.table === "opportunities" && (c.op === "insert" || c.op === "update"))
    .flatMap((c) => (Array.isArray(c.payload) ? c.payload : [c.payload]) as Record<string, unknown>[]);
}
function expectOnlyAllowedColumns() {
  const payloads = opportunityPayloads();
  expect(payloads.length).toBeGreaterThan(0);
  for (const p of payloads) {
    for (const k of Object.keys(p)) expect(ALLOWED.has(k), `unexpected column ${k}`).toBe(true);
    for (const k of COUNTER_AND_SLOT_COLUMNS) expect(p).not.toHaveProperty(k);
  }
}

const OPP_ROW = {
  id: "o1", event_id: "e1", series_id: "s1", title: "Shift", description: "d", location: "Room 803", category: "",
  starts_at: "2026-10-06T22:00:00Z", ends_at: "2026-10-07T00:00:00Z", capacity: 4, hours_value: 2, bonus_hours: 0,
  color: "#111", image_url: null, status: "open", publish_at: null, created_by: "admin", created_at: "2026-09-01T00:00:00Z",
  confirmed_count: 3,
};
const SERIES_ROW = {
  id: "s1", event_id: "e1", title: "Shift", description: "d", location: "Room 803", start_time: "15:00",
  duration_minutes: 120, capacity: 4, hours_value: 2, bonus_hours: 0, schedule: { kind: "dates", dates: ["2026-10-06"] },
  created_by: "admin", created_at: "2026-09-01T00:00:00Z",
};
const template = { title: "Shift", description: "d", location: "Room 803", startTime: "15:00", durationMinutes: 120, capacity: 4, hoursValue: 2, bonusHours: 0 };

describe("opportunity writers never carry the counter or slot columns (no network)", () => {
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("the allow-list itself excludes the counter and slot columns", () => {
    for (const k of COUNTER_AND_SLOT_COLUMNS) expect(ALLOWED.has(k)).toBe(false);
  });

  it("shiftInsert emits only allow-listed columns", () => {
    const row = shiftInsert({
      eventId: "e1", seriesId: null, template, startsAt: "2026-10-06T22:00:00Z", endsAt: "2026-10-07T00:00:00Z",
      status: "open", publishAt: null, imageUrl: null, color: "#111", category: "", createdBy: "admin",
    });
    expect(Object.keys(row).every((k) => ALLOWED.has(k))).toBe(true);
  });

  it("createOpportunity insert is allow-listed", async () => {
    fake.respondWith((c) => c.table === "opportunities" && c.op === "insert" ? { data: OPP_ROW } : undefined);
    await supabaseDb.createOpportunity({
      eventId: "e1", title: "T", description: "d", location: "L", category: "", startsAt: "2026-10-06T22:00:00Z", endsAt: "2026-10-07T00:00:00Z",
      capacity: 4, hoursValue: 2, color: "#111", status: "open", createdBy: "admin",
    });
    expectOnlyAllowedColumns();
  });

  it("writes shift details and rejects overlong notes before a Supabase call", async () => {
    fake.respondWith((c) => c.table === "opportunities" && c.op === "select" ? { data: OPP_ROW } : undefined);
    fake.respondWith((c) => c.table === "opportunities" && c.op === "update" ? { data: { ...OPP_ROW, details: "Meet at the gate." } } : undefined);
    expect((await supabaseDb.updateOpportunity("o1", { details: "Meet at the gate." }, "admin")).details).toBe("Meet at the gate.");
    expect(opportunityPayloads()[0]).toEqual({ details: "Meet at the gate." });
    fake.calls.length = 0;
    await expect(supabaseDb.updateOpportunity("o1", { details: "x".repeat(501) }, "admin")).rejects.toThrow(/500 characters/);
    expect(fake.calls).toHaveLength(0);
  });

  it("updateOpportunity drops a smuggled confirmedCount / confirmed_count", async () => {
    fake.respondWith((c) => c.table === "opportunities" && c.op === "select" ? { data: OPP_ROW } : undefined);
    fake.respondWith((c) => c.table === "opportunities" && c.op === "update" ? { data: OPP_ROW } : undefined);
    await supabaseDb.updateOpportunity("o1", { title: "New", confirmedCount: 99, confirmed_count: 99 } as never, "admin");
    expectOnlyAllowedColumns();
    expect(opportunityPayloads()[0]).toEqual({ title: "New" });
  });

  it("createEventPlan bulk insert is allow-listed", async () => {
    fake.respondWith((c) => c.table === "opportunity_events" && c.op === "insert" ? { data: { id: "e2" } } : undefined);
    fake.respondWith((c) => c.table === "opportunity_series" && c.op === "insert" ? { data: SERIES_ROW } : undefined);
    // The fake has no plan-loading rows, so the writes land and the reload is the one expected rejection.
    await expect(supabaseDb.createEventPlan({
      event: { name: "E", welcomeMessage: "", category: "", defaultLocation: "L", color: "#111", createdBy: "admin" },
      series: { template, schedule: { kind: "dates", dates: ["2026-10-06"] } },
      shifts: [{ startsAt: "2026-10-08T22:00:00Z", endsAt: "2026-10-09T00:00:00Z", template }],
      status: "open", actor: "admin",
    })).rejects.toThrow("event plan vanished immediately after creation");
    expectOnlyAllowedColumns();
    expect(opportunityPayloads().length).toBe(2);
  });
});

describe("capacity CHECK / GZ006 becomes a DataRejection (no network)", () => {
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("updateOpportunity maps the CHECK failure to a 409 GZ006 rejection", async () => {
    fake.respondWith((c) => c.table === "opportunities" && c.op === "select" ? { data: OPP_ROW } : undefined);
    fake.respondWith((c) => c.table === "opportunities" && c.op === "update" ? { error: CHECK_FAILURE } : undefined);
    await expect(supabaseDb.updateOpportunity("o1", { capacity: 4, title: "x" }, "admin"))
      .rejects.toMatchObject({ name: "DataRejection", status: 409, message: /Remove someone/ });
  });

  it("updateSeries at occurrence scope maps the CHECK failure the same way", async () => {
    fake.respondWith((c) => c.table === "opportunity_series" ? { data: SERIES_ROW } : undefined);
    fake.respondWith((c) => c.table === "opportunities" && c.op === "select" ? { data: OPP_ROW } : undefined);
    fake.respondWith((c) => c.table === "opportunities" && c.op === "update" ? { error: CHECK_FAILURE } : undefined);
    await expect(supabaseDb.updateSeries({
      seriesId: "s1", opportunityId: "o1", scope: "occurrence", template: { capacity: 1 }, actor: "admin",
    })).rejects.toMatchObject({ name: "DataRejection", status: 409, message: /Remove someone/ });
  });

  it("the occurrence update payload is allow-listed", async () => {
    fake.respondWith((c) => c.table === "opportunity_series" ? { data: SERIES_ROW } : undefined);
    fake.respondWith((c) => c.table === "opportunities" && c.op === "select" ? { data: OPP_ROW } : undefined);
    // The fake has no plan-loading rows, so the update lands and the reload is the one expected rejection.
    await expect(supabaseDb.updateSeries({
      seriesId: "s1", opportunityId: "o1", scope: "occurrence", template: { title: "Solo" }, actor: "admin",
    })).rejects.toThrow("event plan not found after series edit");
    expectOnlyAllowedColumns();
  });
});
