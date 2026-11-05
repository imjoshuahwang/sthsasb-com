import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GZ_ERRORS, assertCanCancel, assertEligible, canCancel, decideSlot, findOverlap, mapPostgresError,
} from "../core";
import { isDataRejection } from "../errors";
import { mockDb } from "../mock";
rosterOnWrite(mockDb);
import { resetMockStore, store } from "../mock/store";
import { rosterOnWrite } from "./seed-roster";

const NOW = Date.parse("2031-03-01T12:00:00.000Z");
const w = (title: string, s: string, e: string) => ({ id: title, title, startsAt: s, endsAt: e });
const thrown = (fn: () => unknown) => {
  try { fn(); } catch (e) { return e as { status: number; message: string }; }
  throw new Error("did not throw");
};

describe("core signup rules", () => {
  it("decideSlot", () => {
    expect(decideSlot(1, 2)).toBe("confirmed");
    expect(decideSlot(2, 2)).toBe("waitlist");
    expect(decideSlot(0, 0)).toBe("waitlist");
  });

  it("findOverlap is half-open", () => {
    const a = w("A", "2031-03-02T12:00:00Z", "2031-03-02T12:30:00Z");
    expect(findOverlap(w("B", "2031-03-02T12:15:00Z", "2031-03-02T13:00:00Z"), [a])).toBe(a);
    expect(findOverlap(w("B", "2031-03-02T12:30:00Z", "2031-03-02T13:00:00Z"), [a])).toBeNull();
    expect(findOverlap(w("B", "2031-03-02T11:30:00Z", "2031-03-02T12:00:00Z"), [a])).toBeNull();
    expect(findOverlap(w("B", "2031-03-02T11:00:00Z", "2031-03-02T14:00:00Z"), [a])).toBe(a);
  });

  it("assertCanCancel: GZ004 for students after start or once marked, staff anytime", () => {
    const base = { startsAt: new Date(NOW + 60_000).toISOString(), attended: null, now: NOW };
    expect(() => assertCanCancel({ ...base, asStaff: false })).not.toThrow();
    const e = thrown(() => assertCanCancel({ ...base, asStaff: false, now: NOW + 60_000 }));
    expect(e).toMatchObject({ status: 409, message: "This shift already started. Ask your ASB advisor to change it." });
    expect(canCancel({ ...base, asStaff: false, attended: false })).toBe(false);
    expect(canCancel({ ...base, asStaff: true, attended: true, now: NOW + 9e9 })).toBe(true);
  });

  it("assertEligible: GZ002", () => {
    expect(() => assertEligible(11, null)).not.toThrow();
    expect(() => assertEligible(12, [11, 12])).not.toThrow();
    expect(thrown(() => assertEligible(9, [11, 12]))).toMatchObject({ status: 403, message: "This shift is for grades 11-12." });
  });

  it("mapPostgresError", () => {
    expect(mapPostgresError({ code: "GZ003", message: "You're already signed up for Club Rush at that time." })?.status).toBe(409);
    expect(mapPostgresError({ code: "23P01", message: "conflicting key" })?.message).toContain("at that time");
    expect(mapPostgresError({ code: "23514", message: 'violates check constraint "opportunities_confirmed_count_check"' })?.status).toBe(409);
    expect(mapPostgresError({ code: "23514", message: "other check" })).toBeNull();
    expect(mapPostgresError({ code: "42P01" })).toBeNull();
    expect(Object.keys(GZ_ERRORS)).toHaveLength(16);
  });
});

describe("mock backend signup rules", () => {
  beforeEach(() => { resetMockStore(); vi.useFakeTimers(); vi.setSystemTime(NOW); });
  afterEach(() => vi.useRealTimers());

  const shift = (title: string, startsAt: string, endsAt: string, capacity = 5) => mockDb.createOpportunity({
    title, description: "d", location: "l", category: "c", startsAt, endsAt, capacity, hoursValue: 1,
    color: "#000", imageUrl: null, status: "open", publishAt: null, createdBy: "t", seriesId: null,
  } as never);
  // Names come from the account, so each fixture student registers first.
  const su = async (opportunityId: string, n: string) => {
    const email = `${n}@students.sths.org`;
    if (!(await mockDb.getAccount(email))) await mockDb.createAccount({ email, name: n, passwordHash: "h", role: "student" });
    return mockDb.signUp({ opportunityId, studentEmail: email });
  };
  const rej = async (p: Promise<unknown>) => {
    const e = await p.then(() => null, (x) => x);
    expect(isDataRejection(e)).toBe(true);
    return e as { status: number; message: string };
  };

  it.each([
    ["archived", { archivedAt: new Date(NOW - 1).toISOString() }],
    ["unpublished", { publishAt: new Date(NOW + 1).toISOString() }],
    ["already started", { startsAt: new Date(NOW).toISOString() }],
  ])("refuses an %s shift with GZ001", async (_reason, patch) => {
    const opportunity = await shift("Restricted", "2031-03-02T12:00:00Z", "2031-03-02T13:00:00Z");
    Object.assign(store().opportunities.find((o) => o.id === opportunity.id)!, patch);
    expect(await rej(su(opportunity.id, "x"))).toMatchObject({
      status: 409, code: "GZ001", message: GZ_ERRORS.GZ001.message(),
    });
    expect(store().signups.filter((s) => s.opportunityId === opportunity.id)).toHaveLength(0);
  });

  it("refuses a wrong-grade signup with GZ002", async () => {
    const opportunity = await shift("Upper grades", "2031-03-02T12:00:00Z", "2031-03-02T13:00:00Z");
    store().opportunities.find((o) => o.id === opportunity.id)!.eligibleGrades = [11, 12];
    const email = "x@students.sths.org";
    store().roster.set(email, { email, studentId: "12345678", firstName: "Test", lastName: "Student",
      preferredName: null, gradeLevel: 10, active: true, source: "manual", importBatch: null });
    expect(await rej(su(opportunity.id, "x"))).toMatchObject({
      status: 403, code: "GZ002", message: "This shift is for grades 11-12.",
    });
    expect(store().signups.filter((s) => s.opportunityId === opportunity.id)).toHaveLength(0);
  });

  it("rejects an overlap (waitlist counts) naming the clash; allows back-to-back", async () => {
    const a = await shift("Club Rush", "2031-03-02T12:00:00Z", "2031-03-02T12:30:00Z", 1);
    const b = await shift("Bake Sale", "2031-03-02T12:15:00Z", "2031-03-02T13:00:00Z");
    const c = await shift("Cleanup", "2031-03-02T12:30:00Z", "2031-03-02T13:00:00Z");
    await su(a.id, "x");
    expect((await su(a.id, "y")).slot).toBe("waitlist");
    expect(await rej(su(b.id, "y"))).toMatchObject({ status: 409, message: "You're already signed up for Club Rush 4:00-4:30 AM." });
    await expect(su(c.id, "y")).resolves.toMatchObject({ slot: "confirmed" });
  });

  it("formats the clash in 12-hour school time", async () => {
    const noon = await shift("Club Rush", "2031-03-02T20:00:00Z", "2031-03-02T20:30:00Z");
    const am = await shift("Brunch", "2031-03-02T19:30:00Z", "2031-03-02T20:15:00Z");
    const x = await shift("X", "2031-03-02T20:10:00Z", "2031-03-02T20:20:00Z");
    await su(noon.id, "q");
    await su(am.id, "r");
    expect((await rej(su(x.id, "q"))).message).toBe("You're already signed up for Club Rush 12:00-12:30 PM.");
    expect((await rej(su(x.id, "r"))).message).toBe("You're already signed up for Brunch 11:30 AM-12:15 PM.");
  });

  it("refuses to cancel when the opportunity is missing", async () => {
    const a = await shift("A", "2031-03-02T12:00:00Z", "2031-03-02T12:30:00Z");
    const s1 = await su(a.id, "x");
    store().opportunities = store().opportunities.filter((o) => o.id !== a.id);
    await expect(mockDb.cancelSignup({ signupId: s1.id, actor: "x@students.sths.org" })).rejects.toThrow(/not found/);
  });

  it("replays a duplicate signup instead of erroring", async () => {
    const a = await shift("A", "2031-03-02T12:00:00Z", "2031-03-02T12:30:00Z");
    const first = await su(a.id, "x");
    expect((await su(a.id, "x")).id).toBe(first.id);
  });

  it("cancel cutoff: student refused once marked or after start, staff may", async () => {
    const b = await shift("B", "2031-03-02T12:00:00Z", "2031-03-02T13:00:00Z");
    const later = await shift("L", "2031-03-01T12:30:00Z", "2031-03-01T13:30:00Z");
    const s2 = await su(b.id, "x");
    await mockDb.setAttendance({ signupId: s2.id, attended: true, actor: "staff" });
    expect(await rej(mockDb.cancelSignup({ signupId: s2.id, actor: "x@students.sths.org" }))).toMatchObject({ status: 409 });
    const s3 = await su(later.id, "z");
    vi.setSystemTime(Date.parse("2031-03-01T12:30:00Z")); // shift starts
    expect(await rej(mockDb.cancelSignup({ signupId: s3.id, actor: "z@students.sths.org" })))
      .toMatchObject({ message: "This shift already started. Ask your ASB advisor to change it." });
    await expect(mockDb.cancelSignup({ signupId: s3.id, actor: "staff", asAdmin: true })).resolves.toBeUndefined();
  });

  // #154: the mock refuses exactly where cancel_signup raises GZ004 (attended
  // is set, true or false, or now >= starts_at), with the same code and copy.
  it("cancel refusal carries GZ004 on a fixed clock: one ms before start ok, at start refused, marked refused, staff exempt", async () => {
    const startsAt = "2031-03-01T13:00:00Z";
    const o = await shift("Fixed", startsAt, "2031-03-01T14:00:00Z");
    const early = await su(o.id, "early");
    vi.setSystemTime(Date.parse(startsAt) - 1);
    await expect(mockDb.cancelSignup({ signupId: early.id, actor: "early@students.sths.org" })).resolves.toBeUndefined();

    const late = await su(o.id, "late");
    vi.setSystemTime(Date.parse(startsAt));
    expect(await rej(mockDb.cancelSignup({ signupId: late.id, actor: "late@students.sths.org" })))
      .toMatchObject({ status: 409, code: "GZ004", message: GZ_ERRORS.GZ004.message() });

    vi.setSystemTime(NOW);
    const absent = await su(o.id, "absent");
    store().signups.find((x) => x.id === absent.id)!.attended = false; // marked absent still blocks
    vi.setSystemTime(Date.parse(startsAt) - 3600_000);
    expect(await rej(mockDb.cancelSignup({ signupId: absent.id, actor: "absent@students.sths.org" })))
      .toMatchObject({ status: 409, code: "GZ004" });
    expect(store().signups.find((x) => x.id === absent.id)!.state).toBe("active");
    await expect(mockDb.cancelSignup({ signupId: absent.id, actor: "staff", asAdmin: true })).resolves.toBeUndefined();
  });

  it("cancelling a confirmed signup promotes the waitlist head once; stored slot/seq/count mirror 0031", async () => {
    const a = await shift("A", "2031-03-02T12:00:00Z", "2031-03-02T12:30:00Z", 1);
    const x = await su(a.id, "x");
    const y = await su(a.id, "y");
    const z = await su(a.id, "z");
    expect(store().confirmedCounts.get(a.id)).toBe(1);
    expect(y.seq! < z.seq!).toBe(true);
    await mockDb.cancelSignup({ signupId: x.id, actor: "x@students.sths.org" });
    await mockDb.cancelSignup({ signupId: x.id, actor: "x@students.sths.org" }); // no-op
    const slots = Object.fromEntries(
      store().signups.filter((s) => s.opportunityId === a.id && s.state === "active").map((s) => [s.studentName, s.slot]),
    );
    expect(slots).toEqual({ y: "confirmed", z: "waitlist" });
    expect(store().confirmedCounts.get(a.id)).toBe(1);
  });
});
