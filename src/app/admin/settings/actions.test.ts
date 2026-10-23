import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ getSession: vi.fn(), getAccount: vi.fn(), setAccountStatus: vi.fn(async () => undefined), setSetting: vi.fn(async () => ({})) }));
vi.mock("@/lib/auth", () => ({ getSession: m.getSession }));
vi.mock("@/lib/data", () => ({ db: { getAccount: m.getAccount, setAccountStatus: m.setAccountStatus, setSetting: m.setSetting } }));
vi.mock("../revalidate", () => ({ revalidateFor: vi.fn() }));
import { approveStaffAction, rejectStaffAction, setGradeBandsAction, setAtRiskLeadDaysAction, setGradingPeriodsAction, setHoursGoalAction } from "./actions";

const pending = { email: "new@esuhsd.org", role: "staff", status: "pending" };
beforeEach(() => { vi.clearAllMocks(); m.getSession.mockResolvedValue({ email: "boss@esuhsd.org", isStaff: true, isAdmin: true }); m.getAccount.mockResolvedValue(pending); });

describe("staff approval actions (#102)", () => {
  it("approve sets active, reject sets deleted", async () => {
    expect((await approveStaffAction("New@esuhsd.org")).ok).toBe(true);
    expect(m.setAccountStatus).toHaveBeenCalledWith({ email: "new@esuhsd.org", status: "active", actor: "boss@esuhsd.org" });
    await rejectStaffAction("new@esuhsd.org");
    expect(m.setAccountStatus).toHaveBeenLastCalledWith({ email: "new@esuhsd.org", status: "deleted", actor: "boss@esuhsd.org" });
  });
  it("is admin-only", async () => {
    m.getSession.mockResolvedValue({ email: "s@esuhsd.org", isStaff: true, isAdmin: false });
    expect((await approveStaffAction("new@esuhsd.org")).ok).toBe(false);
    expect(m.setAccountStatus).not.toHaveBeenCalled();
  });
  it("refuses accounts that are not pending staff", async () => {
    m.getAccount.mockResolvedValue({ ...pending, status: "active" });
    expect((await rejectStaffAction("new@esuhsd.org")).ok).toBe(false);
    expect(m.setAccountStatus).not.toHaveBeenCalled();
  });
});

describe("hours goal action (#144)", () => {
  it("any staff can set a whole-number goal", async () => {
    m.getSession.mockResolvedValue({ email: "s@esuhsd.org", isStaff: true, isAdmin: false });
    expect((await setHoursGoalAction(30)).ok).toBe(true);
    expect(m.setSetting).toHaveBeenCalledWith({ key: "hours_goal", value: 30, actor: "s@esuhsd.org" });
  });
  it("rejects a goal outside 1-500 or a fraction, and non-staff", async () => {
    expect((await setHoursGoalAction(0)).ok).toBe(false);
    expect((await setHoursGoalAction(501)).ok).toBe(false);
    expect((await setHoursGoalAction(2.5)).ok).toBe(false);
    m.getSession.mockResolvedValue(null);
    expect((await setHoursGoalAction(30)).ok).toBe(false);
    expect(m.setSetting).not.toHaveBeenCalled();
  });
});

describe("grade bands action (#202)", () => {
  const bands = [{ min_hours: 5, letter: "C" }, { min_hours: 10, letter: "B" }];
  it("any staff can save ascending bands", async () => {
    m.getSession.mockResolvedValue({ email: "s@esuhsd.org", isStaff: true, isAdmin: false });
    expect((await setGradeBandsAction(bands)).ok).toBe(true);
    expect(m.setSetting).toHaveBeenCalledWith({ key: "grade_bands", value: bands, actor: "s@esuhsd.org" });
  });
  it("rejects bad bands with the reason, and non-staff", async () => {
    const result = await setGradeBandsAction([bands[1], bands[0]]);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/ascend/i);
    expect((await setGradeBandsAction("A")).ok).toBe(false);
    m.getSession.mockResolvedValue(null);
    expect((await setGradeBandsAction(bands)).ok).toBe(false);
    expect(m.setSetting).not.toHaveBeenCalled();
  });
});

describe("grading periods action (#203)", () => {
  const periods = [{ name: "S1", closes_on: "2026-12-18", target_hours: 12 }, { name: "S2", closes_on: "2027-06-03", target_hours: 13 }];
  it("any staff can save ascending periods, and an empty list clears them", async () => {
    m.getSession.mockResolvedValue({ email: "s@esuhsd.org", isStaff: true, isAdmin: false });
    expect((await setGradingPeriodsAction(periods)).ok).toBe(true);
    expect(m.setSetting).toHaveBeenCalledWith({ key: "grading_periods", value: periods, actor: "s@esuhsd.org" });
    expect((await setGradingPeriodsAction([])).ok).toBe(true);
  });
  it("rejects bad periods with the reason, and non-staff", async () => {
    const result = await setGradingPeriodsAction([periods[1], periods[0]]);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/ascend|order|after/i);
    expect((await setGradingPeriodsAction("S1")).ok).toBe(false);
    expect((await setGradingPeriodsAction([{ ...periods[0], target_hours: 0 }])).ok).toBe(false);
    m.getSession.mockResolvedValue(null);
    expect((await setGradingPeriodsAction(periods)).ok).toBe(false);
    expect(m.setSetting).not.toHaveBeenCalled();
  });
});

describe("at-risk lead days action (#211)", () => {
  it("any staff can save a whole number of days from 1 to 60", async () => {
    m.getSession.mockResolvedValue({ email: "s@esuhsd.org", isStaff: true, isAdmin: false });
    expect((await setAtRiskLeadDaysAction(21)).ok).toBe(true);
    expect(m.setSetting).toHaveBeenCalledWith({ key: "at_risk_lead_days", value: 21, actor: "s@esuhsd.org" });
    expect((await setAtRiskLeadDaysAction(1)).ok).toBe(true);
    expect((await setAtRiskLeadDaysAction(60)).ok).toBe(true);
  });
  it("rejects out-of-range, fractional, non-numeric, and non-staff", async () => {
    for (const bad of [0, 61, 2.5, "14", null]) expect((await setAtRiskLeadDaysAction(bad)).ok).toBe(false);
    expect(m.setSetting).not.toHaveBeenCalled();
    m.getSession.mockResolvedValue(null);
    expect((await setAtRiskLeadDaysAction(14)).ok).toBe(false);
    expect(m.setSetting).not.toHaveBeenCalled();
  });
});
