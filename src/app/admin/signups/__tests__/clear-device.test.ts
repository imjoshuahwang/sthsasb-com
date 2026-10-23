import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  clearCheckinDevice: vi.fn(),
  session: { isStaff: true, isAdmin: false, role: "staff", email: "adv@esuhsd.org" } as { isStaff: boolean; email: string } | null,
}));

vi.mock("@/lib/auth", () => ({ getSession: async () => state.session }));
vi.mock("@/lib/data", () => ({ db: { clearCheckinDevice: state.clearCheckinDevice } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/data/admin-cache", () => ({
  revalidateAdminRoster: vi.fn(), revalidateAdminTriage: vi.fn(),
  revalidateAdminAudit: vi.fn(), revalidateAdminReads: vi.fn(),
}));
vi.mock("@/lib/data/public-cache", () => ({
  revalidatePublicOpportunities: vi.fn(), revalidatePublicLeaderboard: vi.fn(),
  revalidatePublicAnnouncements: vi.fn(), revalidatePublicClubs: vi.fn(), revalidatePublicBoards: vi.fn(),
}));

import { clearCheckinDeviceAction } from "../actions";

beforeEach(() => {
  state.clearCheckinDevice.mockReset().mockResolvedValue(undefined);
  state.session = { isStaff: true, email: "adv@esuhsd.org" };
});

describe("clearCheckinDeviceAction", () => {
  it("rejects non-staff without touching the backend", async () => {
    state.session = { isStaff: false, email: "kid@student.esuhsd.org" };
    const result = await clearCheckinDeviceAction("s1", "dead phone");
    expect(result.ok).toBe(false);
    expect(state.clearCheckinDevice).not.toHaveBeenCalled();
  });

  it("rejects a signed-out caller", async () => {
    state.session = null;
    expect((await clearCheckinDeviceAction("s1", "dead phone")).ok).toBe(false);
    expect(state.clearCheckinDevice).not.toHaveBeenCalled();
  });

  it("passes signup, actor and trimmed reason for staff", async () => {
    const result = await clearCheckinDeviceAction("s1", "  shared phone ");
    expect(result.ok).toBe(true);
    expect(state.clearCheckinDevice).toHaveBeenCalledWith({ signupId: "s1", actor: "adv@esuhsd.org", reason: "shared phone" });
  });

  it("requires a reason", async () => {
    const result = await clearCheckinDeviceAction("s1", "   ");
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/reason/i) });
    expect(state.clearCheckinDevice).not.toHaveBeenCalled();
  });
});
