import { beforeEach, describe, expect, it, vi } from "vitest";
import { rosterOnWrite } from "./seed-roster";

const mockState = vi.hoisted(() => ({
  respond: (_q: { table: string; operation: string }) => {
    void _q;
    return { data: null as unknown, error: null as { message: string } | null };
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from(table: string) {
      let operation = "select";
      const result = () => mockState.respond({ table, operation });
      const query: Record<string, unknown> & PromiseLike<unknown> = {
        select: () => query,
        insert: () => { operation = "insert"; return query; },
        update: () => { operation = "update"; return query; },
        upsert: () => { operation = "upsert"; return query; },
        delete: () => { operation = "delete"; return query; },
        eq: () => query, in: () => query, is: () => query, gt: () => query,
        gte: () => query, lte: () => query, or: () => query, order: () => query, limit: () => query,
        range: () => Promise.resolve(mockState.respond({ table, operation })),
        maybeSingle: () => Promise.resolve(result()),
        single: () => Promise.resolve(result()),
        then: (resolve, reject) => Promise.resolve(result()).then(resolve, reject),
      };
      return query;
    },
  }),
}));

import {
  HOURS_REQUEST_MAX_HOURS, HOURS_REQUEST_MAX_JUSTIFICATION, HOURS_REQUEST_MAX_PENDING,
  assertAttendanceAllowed, assertCapacity, assertHoursAdjustment, assertHoursRequest,
  assertSignupOpen, decodeCardId, encodeCardId,
} from "../core";
import { buildHoursRequestCards } from "../derive";
import { isDataRejection } from "../errors";
import { mockDb } from "../mock";
rosterOnWrite(mockDb);
import { supabaseDb } from "../supabase";
import type { HoursRequest } from "../../types";

function rejection(fn: () => unknown) {
  try { fn(); } catch (e) { return e as { status: number; message: string }; }
  throw new Error("expected a rejection");
}

describe("core rules", () => {
  it("exports the agreed limits", () => {
    expect([HOURS_REQUEST_MAX_HOURS, HOURS_REQUEST_MAX_JUSTIFICATION, HOURS_REQUEST_MAX_PENDING]).toEqual([24, 1000, 5]);
  });

  it("assertHoursAdjustment rejects out-of-range and non-finite hours with a DataRejection", () => {
    expect(() => assertHoursAdjustment(999)).not.toThrow();
    for (const bad of [999.5, -1000, NaN, Infinity]) {
      const e = rejection(() => assertHoursAdjustment(bad));
      expect(isDataRejection(e)).toBe(true);
      expect(e.status).toBe(422);
    }
  });

  it("assertHoursRequest enforces 24h, 1,000 chars and 5 pending", () => {
    const ok = { hours: 24, justification: "x".repeat(1000), pendingCount: 4 };
    expect(() => assertHoursRequest(ok)).not.toThrow();
    for (const bad of [
      { ...ok, hours: 24.5 }, { ...ok, hours: 0 }, { ...ok, justification: "x".repeat(1001) }, { ...ok, pendingCount: 5 },
    ]) {
      expect(isDataRejection(rejection(() => assertHoursRequest(bad)))).toBe(true);
    }
    expect(rejection(() => assertHoursRequest({ ...ok, pendingCount: 5 })).status).toBe(409);
  });

  it("assertSignupOpen gives 409 for closed, draft and ended shifts", () => {
    const now = Date.parse("2030-01-01T00:00:00Z");
    expect(() => assertSignupOpen({ status: "open", endsAt: "2030-01-02T00:00:00Z" }, now)).not.toThrow();
    for (const o of [
      { status: "closed", endsAt: "2030-01-02T00:00:00Z" },
      { status: "draft", endsAt: "2030-01-02T00:00:00Z" },
      { status: "open", endsAt: "2029-12-31T00:00:00Z" },
    ] as const) {
      expect(rejection(() => assertSignupOpen(o, now)).status).toBe(409);
    }
  });

  it("assertCapacity always refuses dropping below confirmed signups", () => {
    expect(() => assertCapacity({ newCapacity: 5, confirmedCount: 5 })).not.toThrow();
    const r = rejection(() => assertCapacity({ newCapacity: 2, confirmedCount: 5 }));
    expect(r.status).toBe(409);
    expect(r.message).toBe("5 people are confirmed. Remove someone before lowering the spots to 2.");
  });

  it("assertAttendanceAllowed blocks marking a waitlisted student present with 409", () => {
    expect(rejection(() => assertAttendanceAllowed({ attended: true, slot: "waitlist" })).status).toBe(409);
    expect(() => assertAttendanceAllowed({ attended: false, slot: "waitlist" })).not.toThrow();
    expect(() => assertAttendanceAllowed({ attended: true, slot: "confirmed" })).not.toThrow();
  });

  it("cardId codec round-trips every card kind", () => {
    const cases = [
      { kind: "hours_request", id: "abc-1" }, { kind: "attendance", id: "su_9" },
      { kind: "staffing", id: "op:7" }, { kind: "club_review", id: null },
    ] as const;
    for (const c of cases) expect(decodeCardId(encodeCardId(c))).toEqual(c);
    expect(encodeCardId({ kind: "hours_request", id: "z" })).toBe("hoursreq:z");
    expect(encodeCardId({ kind: "club_review", id: null })).toBe("clubs:pending");
    expect(decodeCardId("nonsense")).toBeNull();
  });
});

describe("derive", () => {
  it("buildHoursRequestCards turns pending requests into oldest-first cards", () => {
    const mk = (id: string, createdAt: string, status: HoursRequest["status"]): HoursRequest => ({
      id, studentEmail: "a@b", studentName: "Ann", hours: 3, justification: "helped", voucherNote: null,
      status, createdAt, resolvedAt: null, resolvedBy: null,
    });
    const cards = buildHoursRequestCards([mk("2", "2", "pending"), mk("1", "1", "pending"), mk("3", "3", "approved")]);
    expect(cards.map((c) => c.id)).toEqual(["hoursreq:1", "hoursreq:2"]);
    expect(cards[0]).toMatchObject({ studentName: expect.any(String), hours: expect.any(Number) });
    expect(cards[0]).toMatchObject({ kind: "hours_request", meta: "+3h", yesLabel: "Approve", noLabel: "Deny" });
  });
});

describe("mock backend uses the shared rules", () => {
  it("rejects a 25h request and the 6th pending request", async () => {
    const base = { studentEmail: "lim@students.sths.org", studentName: "Lim", justification: "j" };
    const e = await mockDb.createHoursRequest({ ...base, hours: 25 }).catch((x) => x);
    expect(isDataRejection(e)).toBe(true);
    for (let i = 0; i < 5; i++) await mockDb.createHoursRequest({ ...base, hours: 1 });
    const sixth = await mockDb.createHoursRequest({ ...base, hours: 1 }).catch((x) => x);
    expect(isDataRejection(sixth) && sixth.status).toBe(409);
  });

  it("adjustHours rejects with a DataRejection", async () => {
    const e = await mockDb.adjustHours({ studentEmail: "a@b", hours: 5000, actor: "t" }).catch((x) => x);
    expect(isDataRejection(e)).toBe(true);
  });

  it("lowering capacity below confirmed is refused even when confirmed", async () => {
    const o = await mockDb.createOpportunity({
      title: "T", description: "d", location: "l", category: "c",
      startsAt: "2031-01-01T10:00:00.000Z", endsAt: "2031-01-01T12:00:00.000Z",
      capacity: 3, hoursValue: 2, color: "#000", imageUrl: null, status: "open",
      publishAt: null, createdBy: "t", seriesId: null,
    } as never);
    for (const n of ["a", "b", "c"]) {
      await mockDb.signUp({ opportunityId: o.id, studentEmail: `${n}@students.sths.org` });
    }
    const e = await mockDb.updateOpportunity(o.id, { capacity: 1 }, "t").catch((x) => x);
    expect(isDataRejection(e) && e.status).toBe(409);
    const again = await mockDb.updateOpportunity(o.id, { capacity: 1 }, "t").catch((x) => x);
    expect(isDataRejection(again) && again.status).toBe(409);
  });
});

describe("supabase backend uses the shared rules", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
  });

  it("adjustHours and createHoursRequest reject before writing", async () => {
    mockState.respond = () => { throw new Error("must not touch the database"); };
    const a = await supabaseDb.adjustHours({ studentEmail: "a@b", hours: 5000, actor: "t" }).catch((x) => x);
    expect(isDataRejection(a) && a.status).toBe(422);
    const r = await supabaseDb.createHoursRequest({ studentEmail: "a@b", studentName: "A", hours: 25, justification: "j" }).catch((x) => x);
    expect(isDataRejection(r) && r.status).toBe(422);
  });

  it("createHoursRequest rejects when 5 requests are already pending", async () => {
    mockState.respond = ({ table, operation }) => {
      if (table === "hours_requests" && operation === "select") {
        return { data: [1, 2, 3, 4, 5].map((n) => ({ id: String(n) })), error: null };
      }
      return { data: null, error: null };
    };
    const e = await supabaseDb.createHoursRequest({ studentEmail: "a@b", studentName: "A", hours: 1, justification: "j" }).catch((x) => x);
    expect(isDataRejection(e) && e.status).toBe(409);
  });
});
