import { describe, expect, it } from "vitest";
import type { HoursEntry, HoursRequest } from "../../types";
import {
  DEFAULT_DAILY_HOURS_CAP, flagHoursRequest, flagHoursRequests, parseClaimedDate,
  type TriageFlagShift,
} from "../core/triage-flags";

const TODAY = "2026-10-21";
const EMAIL = "bailey@students.esuhsd.org";

const req = (over: Partial<HoursRequest> = {}): HoursRequest => ({
  id: "r1", studentEmail: EMAIL, studentName: "Bailey Lee", hours: 2,
  justification: "Helped set up the food drive on 2026-10-14", voucherNote: null,
  status: "pending", createdAt: "2026-10-20T18:00:00Z", ...over,
});
const entry = (over: Partial<HoursEntry> = {}): HoursEntry => ({
  id: "e1", studentEmail: EMAIL, studentName: "Bailey Lee", hours: 1, source: "admin_manual",
  createdBy: "admin", createdAt: "2026-09-01T18:00:00Z", ...over,
});
const shift = (over: Partial<TriageFlagShift> = {}): TriageFlagShift => ({
  date: "2026-10-14", lengthHours: 2, ...over,
});
const base = { today: TODAY, schoolYear: "2026-27", entries: [], requests: [], shifts: [shift()] };

describe("parseClaimedDate", () => {
  it("reads ISO and M/D dates, null when absent", () => {
    expect(parseClaimedDate("did it on 2026-10-14", "2026-10-20")).toBe("2026-10-14");
    expect(parseClaimedDate("did it 10/14", "2026-10-20")).toBe("2026-10-14");
    expect(parseClaimedDate("did it 10/14/26", "2026-10-20")).toBe("2026-10-14");
    expect(parseClaimedDate("helped out", "2026-10-20")).toBeNull();
    expect(parseClaimedDate("13/45", "2026-10-20")).toBeNull();
  });

  it("does not read fractions as dates", () => {
    expect(parseClaimedDate("worked 1/2 hour at the booth", "2026-10-20")).toBeNull();
    expect(parseClaimedDate("worked 1/2 hours", "2026-10-20")).toBeNull();
    expect(parseClaimedDate("did 3/4 of the shift", "2026-10-20")).toBeNull();
    expect(parseClaimedDate("the 10/14 shift", "2026-10-20")).toBe("2026-10-14");
    expect(parseClaimedDate("10/14 hours at the booth", "2026-10-20")).toBe("2026-10-14");
    expect(parseClaimedDate("1/2 hr, then 10/14 setup", "2026-10-20")).toBe("2026-10-14");
  });

  it("a bare M/D means the most recent past occurrence", () => {
    expect(parseClaimedDate("food drive 12/20", "2027-01-03T18:00:00Z")).toBe("2026-12-20");
    expect(parseClaimedDate("food drive 10/14", "2026-10-20T18:00:00Z")).toBe("2026-10-14");
    expect(parseClaimedDate("food drive 10/20", "2026-10-20T18:00:00Z")).toBe("2026-10-20");
    expect(parseClaimedDate("food drive 10/25", "2026-10-20T18:00:00Z")).toBe("2025-10-25");
  });
});

describe("flagHoursRequest (#194)", () => {
  it("a clean request shows no flags", () => {
    expect(flagHoursRequest(req(), base)).toEqual([]);
  });

  it("duplicate: another live request claims the same date", () => {
    const other = req({ id: "r2", justification: "Different words entirely 10/14", status: "approved" });
    expect(flagHoursRequest(req(), { ...base, requests: [other] })).toEqual(["duplicate"]);
  });

  it("duplicate: near-identical hours and description within the window", () => {
    const other = req({ id: "r2", justification: "Helped set up the food drive", status: "approved" });
    const r = req({ justification: "helped set up the food drive!" });
    expect(flagHoursRequest(r, { ...base, requests: [other] })).toEqual(["duplicate"]);
  });

  it("duplicate: an existing entry for the same date and hours", () => {
    const e = entry({ hours: 2, createdAt: "2026-10-14T20:00:00Z" });
    expect(flagHoursRequest(req(), { ...base, entries: [e] })).toEqual(["duplicate"]);
  });

  it("a denied or voided earlier ask is not a duplicate", () => {
    const denied = req({ id: "r2", status: "denied" });
    const voided = entry({ hours: 2, createdAt: "2026-10-14T20:00:00Z", voidedAt: "2026-10-15T00:00:00Z" });
    expect(flagHoursRequest(req(), { ...base, requests: [denied], entries: [voided] })).toEqual([]);
  });

  it("the request itself is never its own duplicate", () => {
    expect(flagHoursRequest(req(), { ...base, requests: [req()] })).toEqual([]);
  });

  it("large: above the daily cap", () => {
    const r = req({ hours: DEFAULT_DAILY_HOURS_CAP + 1 });
    expect(flagHoursRequest(r, { ...base, shifts: [shift({ lengthHours: 12 })] })).toEqual(["large"]);
  });

  it("large: well above the matched shift length, under the cap", () => {
    expect(flagHoursRequest(req({ hours: 6 }), base)).toEqual(["large"]);
  });

  it("large: honors a staff daily cap", () => {
    expect(flagHoursRequest(req({ hours: 3 }), { ...base, shifts: [shift({ lengthHours: 3 })], dailyCapHours: 2 })).toEqual(["large"]);
  });

  it("future_or_old: a future date", () => {
    const r = req({ justification: "tabling on 2026-10-30" });
    expect(flagHoursRequest(r, { ...base, shifts: [shift({ date: "2026-10-30" })] })).toEqual(["future_or_old"]);
  });

  it("future_or_old: before the school year", () => {
    const r = req({ justification: "car wash 2026-06-02" });
    expect(flagHoursRequest(r, { ...base, shifts: [shift({ date: "2026-06-02" })] })).toEqual(["future_or_old"]);
  });

  it("future_or_old: school year falls back to the one containing today", () => {
    const r = req({ justification: "car wash 2026-06-02" });
    const ctx = { ...base, schoolYear: undefined, shifts: [shift({ date: "2026-06-02" })] };
    expect(flagHoursRequest(r, ctx)).toEqual(["future_or_old"]);
  });

  it("no_shift_match: no shift on the claimed date", () => {
    expect(flagHoursRequest(req(), { ...base, shifts: [shift({ date: "2026-10-01" })] })).toEqual(["no_shift_match"]);
  });

  it("no_shift_match: no claimed date, no recent shift", () => {
    const r = req({ justification: "helped out" });
    expect(flagHoursRequest(r, { ...base, shifts: [] })).toEqual(["no_shift_match"]);
    expect(flagHoursRequest(r, { ...base, shifts: [shift({ date: "2026-10-15" })] })).toEqual([]);
  });

  it("an undated request cannot be future_or_old or duplicate by date", () => {
    const r = req({ justification: "helped out" });
    expect(flagHoursRequest(r, { ...base, shifts: [shift({ date: "2026-10-15" })] })).toEqual([]);
  });
});

describe("flagHoursRequests (batched)", () => {
  it("groups by student and only flags requests that need it", () => {
    const other = "dana@students.esuhsd.org";
    const a = req({ id: "a" });
    const b = req({ id: "b", studentEmail: other, justification: "helped out" });
    const flags = flagHoursRequests([a, b], {
      today: TODAY, schoolYear: "2026-27",
      allRequests: [a, b], entries: [],
      shiftsByEmail: new Map([[EMAIL, [shift()]]]),
    });
    expect(flags.get("a")).toBeUndefined();
    expect(flags.get("b")).toEqual(["no_shift_match"]);
  });

  it("two pending requests for the same date flag each other", () => {
    const a = req({ id: "a" });
    const b = req({ id: "b", justification: "worked the booth 10/14" });
    const flags = flagHoursRequests([a, b], {
      today: TODAY, schoolYear: "2026-27", allRequests: [a, b], entries: [],
      shiftsByEmail: new Map([[EMAIL, [shift()]]]),
    });
    expect(flags.get("a")).toEqual(["duplicate"]);
    expect(flags.get("b")).toEqual(["duplicate"]);
  });
});
