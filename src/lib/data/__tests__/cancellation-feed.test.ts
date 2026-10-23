import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockDb } from "../mock";
import { resetMockStore, store } from "../mock/store";
import { setClientForTests, supabaseDb } from "../supabase";
import { createFakeSupabase } from "./fake-supabase";
import { cancellationRows } from "../core/cancellation-feed";

const now = new Date("2026-10-22T18:00:00.000Z");
const student = "ada@students.esuhsd.org";
const staff = "advisor@esuhsd.org";
const fake = createFakeSupabase();
const staffingCases = [
  { confirmed: 1, capacity: 3, hasOpenSeat: false, hasShortCrew: true },
  { confirmed: 2, capacity: 3, hasOpenSeat: true, hasShortCrew: false },
  { confirmed: 3, capacity: 3, hasOpenSeat: false, hasShortCrew: false },
  { confirmed: 0, capacity: 2, hasOpenSeat: false, hasShortCrew: true },
];

describe("advisor cancellation feed", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); resetMockStore(); fake.reset(); setClientForTests(fake.client); });
  afterEach(() => { vi.useRealTimers(); setClientForTests(null); });

  it.each(staffingCases)("core flags $confirmed of $capacity confirmed", ({ confirmed, capacity, hasOpenSeat, hasShortCrew }) => {
    const rows = cancellationRows(
      [{ id: "cancel", at: now.toISOString(), entityId: "signup" }],
      [{ id: "signup", studentEmail: student, studentName: "Ada", opportunityId: "shift" }],
      [{ id: "shift", title: "Rally setup", startsAt: now.toISOString(), capacity, confirmedCount: confirmed }],
      new Map(), null, now,
    );
    expect(rows[0]).toMatchObject({ hasOpenSeat, hasShortCrew });
  });

  it.each(staffingCases)("mock flags $confirmed of $capacity confirmed", async ({ confirmed, capacity, hasOpenSeat, hasShortCrew }) => {
    const s = store();
    s.opportunities.push({ id: "shift", eventId: "event", title: "Rally setup", description: "", location: "Gym", category: "Events", startsAt: now.toISOString(), endsAt: "2026-10-22T20:00:00.000Z", capacity, hoursValue: 2, bonusHours: 0, color: "#000000", status: "open", createdBy: staff, createdAt: now.toISOString() });
    s.signups.push({ id: "cancelled", opportunityId: "shift", studentEmail: student, studentName: "Ada", state: "cancelled_self", attended: null, createdAt: now.toISOString(), slot: "confirmed", seq: 1 });
    for (let i = 0; i < confirmed; i++) s.signups.push({ id: `active-${i}`, opportunityId: "shift", studentEmail: `student-${i}@students.esuhsd.org`, studentName: `Student ${i}`, state: "active", attended: null, createdAt: now.toISOString(), slot: "confirmed", seq: i + 2 });
    s.audit.push({ id: "cancel", at: now.toISOString(), actor: student, action: "signup.cancel", entity: "signup", entityId: "cancelled", detail: "cancelled" });
    expect((await mockDb.getCancellationFeed(staff, now)).rows[0]).toMatchObject({ hasOpenSeat, hasShortCrew });
  });

  it.each(staffingCases)("Supabase flags $confirmed of $capacity confirmed", async ({ confirmed, capacity, hasOpenSeat, hasShortCrew }) => {
    fake.respondWith((c) => {
      if (c.table === "audit_log") return { data: [{ id: "cancel", at: now.toISOString(), entity_id: "signup" }] };
      if (c.table === "app_settings") return { data: null };
      if (c.table === "signups") return { data: [{ id: "signup", student_email: student, student_name: "Ada", opportunity_id: "shift" }] };
      if (c.table === "opportunities") return { data: [{ id: "shift", title: "Rally setup", starts_at: now.toISOString(), capacity, confirmed_count: confirmed }] };
      if (c.table === "roster") return { data: [] };
      return undefined;
    });
    expect((await supabaseDb.getCancellationFeed(staff, now)).rows[0]).toMatchObject({ hasOpenSeat, hasShortCrew });
  });

  it("shows one new late cancellation, then clears its badge on the next visit", async () => {
    const s = store();
    s.opportunities.push({ id: "shift", eventId: "event", title: "Rally setup", description: "", location: "Gym", category: "Events", startsAt: "2026-10-23T17:00:00.000Z", endsAt: "2026-10-23T19:00:00.000Z", capacity: 2, hoursValue: 2, bonusHours: 0, color: "#000000", status: "open", createdBy: staff, createdAt: now.toISOString() });
    s.signups.push({ id: "signup", opportunityId: "shift", studentEmail: student, studentName: "Old name", state: "active", attended: null, createdAt: now.toISOString(), slot: "confirmed", seq: 1 });
    s.roster.set(student, { email: student, studentId: "1", firstName: "Ada", lastName: "Lovelace", preferredName: null, gradeLevel: 12, active: true, source: "manual", importBatch: null });
    await mockDb.cancelSignup({ signupId: "signup", actor: student });
    await mockDb.cancelSignup({ signupId: "signup", actor: student });
    const first = await mockDb.getCancellationFeed(staff, now);
    expect(first.rows).toEqual([expect.objectContaining({ studentName: "Ada Lovelace", shiftTitle: "Rally setup", isLate: true, hasOpenSeat: false, hasShortCrew: true, isNew: true })]);
    await mockDb.markCancellationFeedSeen(staff, first.rows[0].at);
    expect((await mockDb.getCancellationFeed(staff, now)).rows[0].isNew).toBe(false);
    expect((await mockDb.getCancellationFeed("other@esuhsd.org", now)).rows[0].isNew).toBe(true);
    s.audit.unshift({ id: "old", at: "2026-09-01T18:00:00Z", actor: student, action: "signup.cancel", entity: "signup", entityId: "signup", detail: "old" });
    for (let i = 1; i <= 51; i++) s.audit.unshift({ id: `recent-${i}`, at: new Date(now.getTime() - i * 60_000).toISOString(), actor: student, action: "signup.cancel", entity: "signup", entityId: "signup", detail: "cancelled" });
    const capped = await mockDb.getCancellationFeed(staff, now);
    expect(capped.rows).toHaveLength(50);
    expect(capped.rows[0].id).toBe(first.rows[0].id);
    expect(capped.rows.some((r) => r.id === "old" || r.id === "recent-51")).toBe(false);
  });

  it("reads only recent cancel audit rows and joins shift and roster in bounded Supabase queries", async () => {
    fake.respondWith((c) => {
      if (c.table === "audit_log") return { data: [{ id: "a1", at: "2026-10-22T17:00:00Z", entity_id: "s1" }] };
      if (c.table === "app_settings") return { data: null };
      if (c.table === "signups") return { data: [{ id: "s1", student_email: student, student_name: "Old name", opportunity_id: "o1" }] };
      if (c.table === "opportunities") return { data: [{ id: "o1", title: "Rally setup", starts_at: "2026-10-23T17:00:00Z", capacity: 2, confirmed_count: 1 }] };
      if (c.table === "roster") return { data: [{ email: student, first_name: "Ada", last_name: "Lovelace" }] };
      return undefined;
    });
    const feed = await supabaseDb.getCancellationFeed(staff, now);
    expect(feed.rows).toEqual([expect.objectContaining({ studentName: "Ada Lovelace", isLate: true, hasOpenSeat: true, hasShortCrew: false, isNew: true })]);
    expect(fake.on("audit_log")[0].filters).toEqual(expect.arrayContaining([
      { method: "eq", args: ["action", "signup.cancel"] },
      { method: "limit", args: [50] },
    ]));
    await supabaseDb.markCancellationFeedSeen(staff, feed.rows[0].at);
    expect(fake.on("app_settings", "upsert")[0].payload).toMatchObject({ key: `cancel_seen:${staff}`, value: feed.rows[0].at });
  });

  it("uses the supplied clock for Supabase's 24-hour boundary and per-staff new cursor", async () => {
    vi.setSystemTime(new Date("2027-01-01T00:00:00.000Z"));
    fake.respondWith((c) => {
      if (c.table === "audit_log") return { data: [
        { id: "at-boundary", at: now.toISOString(), entity_id: "s1" },
        { id: "past-boundary", at: "2026-10-22T17:59:59.999Z", entity_id: "s1" },
      ] };
      if (c.table === "app_settings") return { data: { value: "2026-10-22T17:59:59.999Z" } };
      if (c.table === "signups") return { data: [{ id: "s1", student_email: student, student_name: "Ada", opportunity_id: "o1" }] };
      if (c.table === "opportunities") return { data: [{ id: "o1", title: "Rally setup", starts_at: "2026-10-23T18:00:00.000Z", capacity: 2, confirmed_count: 0 }] };
      if (c.table === "roster") return { data: [] };
      return undefined;
    });

    const feed = await supabaseDb.getCancellationFeed(staff, now);
    expect(feed.rows).toEqual([
      expect.objectContaining({ id: "at-boundary", isLate: true, isNew: true, hasOpenSeat: false, hasShortCrew: true }),
      expect.objectContaining({ id: "past-boundary", isLate: false, isNew: false, hasOpenSeat: false, hasShortCrew: true }),
    ]);
    expect(fake.on("audit_log")[0].filters).toEqual(expect.arrayContaining([
      { method: "gte", args: ["at", "2026-09-22T18:00:00.000Z"] },
      { method: "lte", args: ["at", now.toISOString()] },
    ]));
  });
});
