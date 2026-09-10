import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ getSession: vi.fn(), getAccount: vi.fn(), verifyPassword: vi.fn(), clear: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getSession: state.getSession }));
vi.mock("@/lib/auth/password", () => ({ verifyPassword: state.verifyPassword, DUMMY_HASH: "dummy" }));
vi.mock("@/lib/auth/throttle", () => ({ clearLoginThrottleForSupport: state.clear }));
vi.mock("@/lib/data", () => ({ db: { getAccount: state.getAccount } }));
vi.mock("@/lib/data/errors", () => ({ publicActionError: () => "safe" }));
vi.mock("@/lib/data/admin-cache", () => ({ revalidateAdminReads: vi.fn() }));
vi.mock("@/lib/data/public-cache", () => ({ revalidatePublicLeaderboard: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { clearLoginThrottleSupportAction } from "../actions";
beforeEach(() => { vi.clearAllMocks(); state.getSession.mockResolvedValue({ isStaff: true, email: "staff@esuhsd.org" }); state.getAccount.mockResolvedValue({ passwordHash: "hash" }); state.verifyPassword.mockResolvedValue(true); state.clear.mockResolvedValue(true); });
describe("throttle support clear", () => {
  it("requires staff and current password before invoking opaque clear RPC paths", async () => {
    state.getSession.mockResolvedValue(null);
    await expect(clearLoginThrottleSupportAction("synthetic@example.test", "pass")).resolves.toEqual({ ok: false, error: "Unable to clear the temporary login throttle." });
    expect(state.clear).not.toHaveBeenCalled();
    state.getSession.mockResolvedValue({ isStaff: true, email: "staff@esuhsd.org" }); state.verifyPassword.mockResolvedValue(false);
    await clearLoginThrottleSupportAction("synthetic@example.test", "bad");
    expect(state.clear).not.toHaveBeenCalled();
  });
  it("clears both scopes but returns no target or bucket information", async () => {
    await expect(clearLoginThrottleSupportAction(" Synthetic@Example.test ", "pass")).resolves.toEqual({ ok: true, data: undefined });
    expect(state.clear).toHaveBeenCalledWith("signin", "synthetic@example.test");
    expect(state.clear).toHaveBeenCalledWith("register", "synthetic@example.test");
  });
});
