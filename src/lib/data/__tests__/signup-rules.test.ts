import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GZ_ERRORS, assertCanCancel, assertEligible, canCancel, decideSlot, findOverlap, mapPostgresError,
} from "../core";
import { isDataRejection } from "../errors";
import { mockDb } from "../mock";
import { resetMockStore, store } from "../mock/store";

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
    expect(Object.keys(GZ_ERRORS)).toHaveLength(10);
  });
});

describe("mock backend signup rules", () => {
  beforeEach(() => { resetMockStore(); vi.useFakeTimers(); vi.setSystemTime(NOW); });
  afterEach(() => vi.useRealTimers());

  const shift = (title: string, startsAt: string, endsAt: string, capacity = 5) => mockDb.createOpportunity({
    title, description: "d", location: "l", category: "c", startsAt, endsAt, capacity, hoursValue: 1,
    color: "#000", imageUrl: null, status: "open", publishAt: null, createdBy: "t", seriesId: null,
  } as never);
  const su = (opportunityId: string, n: string) =>
    mockDb.signUp({ opportunityId, studentEmail: `${n}@students.sths.org`, studentName: n });
  const rej = async (p: Promise<unknown>) => {
    const e = await p.then(() => null, (x) => x);
    expect(isDataRejection(e)).toBe(true);
    return e as { status: number; message: string };
  };

  it("rejects an overlap (waitlist counts) naming the clash; allows back-to-back", async () => {
    const a = await shift("Club Rush", "2031-03-02T12:00:00Z", "2031-03-02T12:30:00Z", 1);
    const b = await shift("Bake Sale", "2031-03-02T12:15:00Z", "2031-03-02T13:00:00Z");
    const c = await shift("Cleanup", "2031-03-02T12:30:00Z", "2031-03-02T13:00:00Z");
    await su(a.id, "x");
    expect((await su(a.id, "y")).slot).toBe("waitlist");
    expect(await rej(su(b.id, "y"))).toMatchObject({ status: 409, message: "You're already signed up for Club Rush at that time." });
    await expect(su(c.id, "y")).resolves.toMatchObject({ slot: "confirmed" });
  });

  it("rejects a duplicate signup plainly", async () => {
    const a = await shift("A", "2031-03-02T12:00:00Z", "2031-03-02T12:30:00Z");
    await su(a.id, "x");
    expect(await rej(su(a.id, "x"))).toMatchObject({ status: 409, message: "You're already signed up for this shift." });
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
