import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkIn, currentCheckinCode } from "../index";
import { mockDb } from "@/lib/data/mock";
import { resetMockStore, store } from "@/lib/data/mock/store";
import { supabaseDb, setClientForTests } from "@/lib/data/supabase";
import { createFakeSupabase } from "@/lib/data/__tests__/fake-supabase";
import { rosterOnWrite } from "@/lib/data/__tests__/seed-roster";
import { signCheckinToken } from "@/lib/data/core/checkin-token";

rosterOnWrite(mockDb);

const SECRET = "test-secret-test-secret-test-secret";
const NOW = Date.parse("2031-03-01T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const tokenFor = (opportunityId: string, nowMs = NOW) => signCheckinToken({ secret: SECRET, opportunityId, nowMs });
const EMAIL = "ann@students.sths.org";

describe("checkIn seam on the mock backend", () => {
  beforeEach(() => { resetMockStore(); vi.useFakeTimers(); vi.setSystemTime(NOW); });
  afterEach(() => vi.useRealTimers());

  const shift = (title: string, startOffsetMs: number, capacity = 5) => mockDb.createOpportunity({
    title, description: "d", location: "l", category: "c", startsAt: iso(NOW + startOffsetMs), endsAt: iso(NOW + startOffsetMs + 3_600_000),
    capacity, hoursValue: 2, color: "#000", imageUrl: null, status: "open", publishAt: null, createdBy: "t", seriesId: null,
  } as never);
  const student = async (n: string) => {
    const email = `${n}@students.sths.org`;
    if (!(await mockDb.getAccount(email))) await mockDb.createAccount({ email, name: n, passwordHash: "h", role: "student" });
    return email;
  };
  const run = (opportunityId: string, token: string, email: string | null, nowMs = NOW) =>
    checkIn({ opportunityId, token, student: email ? { email } : null, nowMs, secret: SECRET }, { db: mockDb });
  const hoursFor = (email: string) => store().hours.filter((h) => h.studentEmail === email && !h.voidedAt);

  it("marks a confirmed signup attended once, on the ledger, with actor qr:<email>", async () => {
    const o = await shift("Rally", 10 * 60_000);
    const email = await student("ann");
    await mockDb.signUp({ opportunityId: o.id, studentEmail: email });
    expect(await run(o.id, tokenFor(o.id), email)).toEqual({ ok: true, already: false, title: "Rally" });
    expect(hoursFor(email)).toHaveLength(1);
    expect(hoursFor(email)[0]).toMatchObject({ hours: 2, createdBy: `qr:${email}` });
    expect(store().audit.some((a) => a.action === "signup.attendance" && a.actor === `qr:${email}`)).toBe(true);
    // Scanning again is a no-op.
    expect(await run(o.id, tokenFor(o.id), email)).toMatchObject({ ok: true, already: true });
    expect(hoursFor(email)).toHaveLength(1);
  });

  it("accepts the previous window, refuses a stale or foreign token, writes nothing", async () => {
    const o = await shift("Rally", 10 * 60_000);
    const other = await shift("Other", 10 * 60_000);
    const email = await student("ann");
    await mockDb.signUp({ opportunityId: o.id, studentEmail: email });
    expect(await run(o.id, tokenFor(o.id, NOW - 1_000), email)).toMatchObject({ ok: true });
    await mockDb.setAttendance({ signupId: (await mockDb.listSignupsForStudent(email))[0].id, attended: false, actor: "staff" });
    expect(await run(o.id, tokenFor(o.id, NOW - 31_000), email)).toMatchObject({ ok: false, reason: "expired" });
    expect(await run(o.id, tokenFor(other.id), email)).toMatchObject({ ok: false, reason: "expired" });
    expect(await run(o.id, "garbage", email)).toMatchObject({ ok: false, reason: "expired" });
    expect(hoursFor(email)).toHaveLength(0);
  });

  it("plain refusals for signed out, no signup, wrong shift and waitlist, with no attendance written", async () => {
    const o = await shift("Rally", 10 * 60_000);
    const full = await shift("Full", 10 * 60_000, 0);
    const mine = await shift("Mine", 5 * 3_600_000);
    const ann = await student("ann");
    const bo = await student("bo");
    await mockDb.signUp({ opportunityId: mine.id, studentEmail: bo });
    await mockDb.signUp({ opportunityId: full.id, studentEmail: ann });
    const before = JSON.stringify(store().hours);
    expect(await run(o.id, tokenFor(o.id), null)).toMatchObject({ ok: false, reason: "signed-out" });
    expect(await run(o.id, tokenFor(o.id), await student("cy"))).toMatchObject({ ok: false, reason: "no-signup" });
    expect(await run(o.id, tokenFor(o.id), bo)).toMatchObject({ ok: false, reason: "wrong-shift" });
    expect(await run(full.id, tokenFor(full.id), ann)).toMatchObject({ ok: false, reason: "waitlisted" });
    expect(await run("nope", "x.y", ann)).toMatchObject({ ok: false, reason: "unknown-shift" });
    expect(JSON.stringify(store().hours)).toBe(before);
  });

  it("is closed before start - 15 min and after the shift ends", async () => {
    const o = await shift("Rally", 20 * 60_000);
    const email = await student("ann");
    await mockDb.signUp({ opportunityId: o.id, studentEmail: email });
    expect(await run(o.id, tokenFor(o.id), email)).toMatchObject({ ok: false, reason: "early" });
    const late = NOW + 20 * 60_000 + 3_600_000 + 1;
    expect(await run(o.id, tokenFor(o.id, late), email, late)).toMatchObject({ ok: false, reason: "ended" });
    expect(hoursFor(email)).toHaveLength(0);
  });

  it("does not flip a signup staff marked absent; asks the student to see staff", async () => {
    const o = await shift("Rally", 10 * 60_000);
    const email = await student("ann");
    await mockDb.signUp({ opportunityId: o.id, studentEmail: email });
    // setAttendance(false) now clears to null (#146); staff "absent" is a stored false (set_attendance_bulk).
    store().signups.find((x) => x.studentEmail === email)!.attended = false;
    const out = await run(o.id, tokenFor(o.id), email);
    expect(out).toMatchObject({ ok: false, reason: "marked-absent" });
    expect(!out.ok && out.message).toMatch(/staff/i);
    expect((await mockDb.listSignupsForStudent(email))[0].attended).toBe(false);
    expect(hoursFor(email)).toHaveLength(0);
  });

  it("currentCheckinCode reports ms until rotation from the server clock", async () => {
    const o = await shift("Rally", 10 * 60_000);
    expect(NOW % 30_000).toBe(0);
    expect((await currentCheckinCode(o.id, { db: mockDb }, NOW + 7_000))?.refreshInMs).toBe(23_000);
  });

  it("currentCheckinCode gives staff a token only inside the window", async () => {
    const o = await shift("Rally", 10 * 60_000);
    const early = await shift("Later", 3_600_000);
    expect((await currentCheckinCode(o.id, { db: mockDb }, NOW))?.token).toEqual(expect.any(String));
    expect(await currentCheckinCode(early.id, { db: mockDb }, NOW)).toMatchObject({ state: "early", token: null });
    expect(await currentCheckinCode("nope", { db: mockDb }, NOW)).toBeNull();
  });
});

describe("checkIn seam on the supabase backend", () => {
  const fake = createFakeSupabase();
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => { setClientForTests(null); vi.restoreAllMocks(); });
  const SU = "11111111-1111-4111-8111-111111111111";
  const OPP = "44444444-4444-4444-8444-444444444444";
  const opp = { id: OPP, title: "Rally", startsAt: iso(NOW + 600_000), endsAt: iso(NOW + 4_200_000) };
  const signup = (over: object = {}) => [{ id: SU, opportunityId: OPP, slot: "confirmed", attended: null, opportunity: opp, ...over }];

  it("writes only through set_attendance_bulk with actor qr:<email>, idempotently", async () => {
    const row = { id: SU, opportunity_id: OPP, student_email: EMAIL, student_name: "Ann", state: "active", attended: null, created_at: iso(NOW - 1_000) };
    fake.respondWith((c) => {
      const byId = c.filters.some((f) => f.method === "eq" && f.args[0] === "id");
      if (c.table === "signups") return { data: byId ? { opportunity_id: OPP } : [row] };
      if (c.table === "opportunities") return { data: { id: OPP, capacity: 5 } };
      if (c.table === "set_attendance_bulk") return { data: { ok: true } };
    });
    vi.spyOn(supabaseDb, "getOpportunity").mockResolvedValue(opp as never);
    const list = vi.spyOn(supabaseDb, "listSignupsForStudent").mockResolvedValue(signup() as never);
    const input = { opportunityId: OPP, token: tokenFor(OPP), student: { email: EMAIL }, nowMs: NOW, secret: SECRET };
    expect(await checkIn(input, { db: supabaseDb })).toEqual({ ok: true, already: false, title: "Rally" });
    expect(fake.on("set_attendance_bulk")).toHaveLength(1);
    expect(fake.on("set_attendance_bulk")[0].payload).toMatchObject({ p_opportunity_id: OPP, p_marks: [{ signup_id: SU, attended: true }], p_actor: `qr:${EMAIL}` });
    expect(fake.calls.filter((c) => c.kind === "from" && c.op !== "select")).toHaveLength(0);
    fake.reset();
    list.mockResolvedValue(signup({ attended: true }) as never);
    expect(await checkIn(input, { db: supabaseDb })).toMatchObject({ ok: true, already: true });
    expect(fake.on("set_attendance_bulk")).toHaveLength(0);
  });

  it("refuses without a confirmed signup and never calls the RPC", async () => {
    vi.spyOn(supabaseDb, "getOpportunity").mockResolvedValue(opp as never);
    vi.spyOn(supabaseDb, "listSignupsForStudent").mockResolvedValue(signup({ slot: "waitlist" }) as never);
    const base = { opportunityId: OPP, token: tokenFor(OPP), nowMs: NOW, secret: SECRET };
    expect(await checkIn({ ...base, student: { email: EMAIL } }, { db: supabaseDb })).toMatchObject({ reason: "waitlisted" });
    expect(await checkIn({ ...base, student: null }, { db: supabaseDb })).toMatchObject({ reason: "signed-out" });
    expect(fake.on("set_attendance_bulk")).toHaveLength(0);
  });
});
