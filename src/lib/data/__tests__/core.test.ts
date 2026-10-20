import { describe, expect, it } from "vitest";
import type { Opportunity, Signup } from "../../types";
import { countsFor, slotSignups, triageKindFromCardId } from "../core";
import { isDataRejection } from "../errors";
import { mockDb } from "../mock";

const sig = (id: string, createdAt: string) => ({ id, createdAt, state: "active" }) as unknown as Signup;

describe("triageKindFromCardId", () => {
  it("maps card id prefixes to kinds", () => {
    expect(triageKindFromCardId("hoursreq:1")).toBe("hours_request");
    expect(triageKindFromCardId("att:1")).toBe("attendance");
    expect(triageKindFromCardId("staff:1")).toBe("staffing");
    expect(triageKindFromCardId("clubs:pending")).toBe("club_review");
  });
});

describe("slotSignups", () => {
  it("orders by createdAt, confirms up to capacity, waitlists the rest", () => {
    const r = slotSignups([sig("c", "3"), sig("a", "1"), sig("d", "4"), sig("b", "2")], 2);
    expect(r.map((x) => [x.id, x.slot, x.position])).toEqual([
      ["a", "confirmed", 1], ["b", "confirmed", 2], ["c", "waitlist", 1], ["d", "waitlist", 2],
    ]);
  });
});

describe("countsFor", () => {
  const opp = { capacity: 3 } as Opportunity;
  it("counts under, at and over capacity", () => {
    expect(countsFor(opp, 1)).toMatchObject({ confirmedCount: 1, waitlistCount: 0, spotsLeft: 2 });
    expect(countsFor(opp, 5)).toMatchObject({ confirmedCount: 3, waitlistCount: 2, spotsLeft: 0 });
  });
});

describe("updateOpportunity end-before-start", () => {
  it("rejects a patch whose endsAt is before startsAt", async () => {
    const o = await mockDb.createOpportunity({
      title: "T", description: "d", location: "l", category: "c",
      startsAt: "2030-01-01T10:00:00.000Z", endsAt: "2030-01-01T12:00:00.000Z",
      capacity: 2, hoursValue: 2, color: "#000", imageUrl: null, status: "open",
      publishAt: null, createdBy: "t", seriesId: null,
    } as never);
    const err = await mockDb.updateOpportunity(o.id, { endsAt: "2030-01-01T09:00:00.000Z" }, "t").catch((e) => e);
    expect(isDataRejection(err)).toBe(true);
    await expect(mockDb.updateOpportunity(o.id, { endsAt: "2030-01-01T10:00:00.000Z" }, "t")).resolves.toBeTruthy();
  });
});
