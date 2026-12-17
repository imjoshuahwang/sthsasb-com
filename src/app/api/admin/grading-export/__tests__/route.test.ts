import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as null | { isStaff: boolean; email: string }, exportPeriodGrades: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getSession: async () => state.session }));
vi.mock("@/lib/data", () => ({ db: { exportPeriodGrades: state.exportPeriodGrades } }));

import { GET } from "../route";

beforeEach(() => {
  state.session = { isStaff: true, email: "advisor@esuhsd.org" };
  state.exportPeriodGrades.mockReset().mockResolvedValue([{
    "student name": '=Zoë, "Z"', email: "z@students.sths.org", grade_level: 11,
    period: "S2", hours: 5, "grade letter": "B", "target met": "N",
  }]);
});

describe("grading CSV route", () => {
  it("requires staff before reading student grades", async () => {
    state.session = null;
    const res = await GET(new Request("https://example.test/api/admin/grading-export?period=S2"));
    expect(res.status).toBe(403);
    expect(state.exportPeriodGrades).not.toHaveBeenCalled();
  });

  it("downloads a UTF-8 Excel-safe CSV and passes the actor and inactive choice", async () => {
    const res = await GET(new Request("https://example.test/api/admin/grading-export?period=S2&includeInactive=1"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const body = new TextDecoder().decode(bytes);
    expect(body).toContain("\"'=Zoë, \"\"Z\"\"\",z@students.sths.org,11,S2,5,B,N");
    expect(state.exportPeriodGrades).toHaveBeenCalledWith({ periodName: "S2", includeInactive: true, actor: "advisor@esuhsd.org" });
  });
});
