import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ listSchoolDays: vi.fn() }));
vi.mock("@/lib/data", () => ({ db: { listSchoolDays: m.listSchoolDays } }));
import { PaceLine } from "../pace-line";

const periods = [{ name: "S1", closes_on: "2026-12-18", target_hours: 12 }, { name: "S2", closes_on: "2027-06-03", target_hours: 13 }];
const calendar: { day: string; dayType: string }[] = [];
for (let t = Date.parse("2026-08-06T00:00:00Z"); t <= Date.parse("2027-06-03T00:00:00Z"); t += 86_400_000) {
  const d = new Date(t);
  if (d.getUTCDay() % 6 !== 0) calendar.push({ day: d.toISOString().slice(0, 10), dayType: "regular" });
}
const render = async (entries: { createdAt: string; hours: number }[], p = periods, today = "2026-09-01") =>
  renderToStaticMarkup((await PaceLine({ periods: p, entries, today })) ?? null);

beforeEach(() => { m.listSchoolDays.mockReset(); m.listSchoolDays.mockResolvedValue(calendar); });

describe("PaceLine (#203)", () => {
  it("renders nothing, and reads no calendar, when no periods are set", async () => {
    expect(await render([], [])).toBe("");
    expect(m.listSchoolDays).not.toHaveBeenCalled();
  });
  it("invites a first shift when there are no hours", async () => {
    expect(await render([])).toContain("Sign up for a shift to start");
  });
  it("shows the open period's deadline and shortfall", async () => {
    const html = await render([{ createdAt: "2026-08-20T20:00:00Z", hours: 3.5 }]);
    expect(html).toMatch(/S1 closes Dec 18, 8\.5 hrs/);
  });
  it("renders nothing, and reads no calendar, once the last period has closed", async () => {
    expect(await render([], periods, "2027-06-04")).toBe("");
    expect(m.listSchoolDays).not.toHaveBeenCalled();
  });
  it("still shows the last period on its closing day", async () => {
    expect(await render([], periods, "2027-06-03")).toContain("Sign up for a shift to start");
  });
});
