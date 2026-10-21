import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ getSession: vi.fn(), getAccount: vi.fn(), setAccountStatus: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({ getSession: m.getSession }));
vi.mock("@/lib/data", () => ({ db: { getAccount: m.getAccount, setAccountStatus: m.setAccountStatus } }));
vi.mock("../revalidate", () => ({ revalidateFor: vi.fn() }));
import { approveStaffAction, rejectStaffAction } from "./actions";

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
