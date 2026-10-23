import { describe, expect, it } from "vitest";
import { DAISY_URL } from "@/lib/daisy";
import { STUDENT_NAV_ITEMS } from "@/lib/nav";
import { ownHoursRequests, sourceLabel } from "@/lib/my-hours";
import { formatHoursNumber } from "@/components/cards/bonus-badge";
import type { HoursRequest } from "@/lib/types";

const req = (id: string, studentEmail: string, createdAt: string): HoursRequest => ({
  id, studentEmail, studentName: "x", hours: 1, justification: "j", status: "pending", createdAt,
});

describe("ownHoursRequests", () => {
  it("keeps only the student's own requests, case-insensitively, newest first", () => {
    const out = ownHoursRequests(
      [req("a", "Me@x.org", "2026-01-01"), req("b", "other@x.org", "2026-02-01"), req("c", "me@x.org", "2026-03-01")],
      "me@x.org",
    );
    expect(out.map((r) => r.id)).toEqual(["c", "a"]);
  });
});

describe("sourceLabel", () => {
  it("replaces every underscore", () => {
    expect(sourceLabel("hours_request_grant")).toBe("hours request grant");
  });
});

describe("hour totals", () => {
  it("formats float sums without binary noise", () => {
    expect(formatHoursNumber(0.1 + 0.2)).toBe("0.3");
  });
});

describe("daisy link", () => {
  it("is the one external student nav item", () => {
    const ext = STUDENT_NAV_ITEMS.filter((n) => n.external);
    expect(ext).toEqual([expect.objectContaining({ href: DAISY_URL, external: true })]);
  });
});
