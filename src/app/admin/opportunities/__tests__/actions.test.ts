import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ updateOpportunity: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  getSession: async () => ({ isStaff: true, isAdmin: true, role: "admin", email: "a@esuhsd.org" }),
}));
vi.mock("@/lib/data", () => ({ db: { updateOpportunity: state.updateOpportunity } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/data/admin-cache", () => ({
  revalidateAdminRoster: vi.fn(), revalidateAdminTriage: vi.fn(),
  revalidateAdminAudit: vi.fn(), revalidateAdminReads: vi.fn(),
}));
vi.mock("@/lib/data/public-cache", () => ({
  revalidatePublicOpportunities: vi.fn(), revalidatePublicLeaderboard: vi.fn(),
  revalidatePublicAnnouncements: vi.fn(), revalidatePublicClubs: vi.fn(), revalidatePublicBoards: vi.fn(),
}));

import { updateOpportunityAction } from "../actions";

beforeEach(() => { state.updateOpportunity.mockReset().mockResolvedValue({ id: "o1" }); });

describe("updateOpportunityAction capacity confirm", () => {
  it("passes confirmCapacityBelowConfirmed through to the backend", async () => {
    await updateOpportunityAction("o1", { capacity: 1 }, { confirmCapacityBelowConfirmed: true });
    expect(state.updateOpportunity).toHaveBeenCalledWith(
      "o1", { capacity: 1 }, "a@esuhsd.org", { confirmCapacityBelowConfirmed: true },
    );
  });
  it("defaults to unconfirmed", async () => {
    await updateOpportunityAction("o1", { capacity: 1 });
    expect(state.updateOpportunity.mock.calls[0][3]).toEqual({ confirmCapacityBelowConfirmed: false });
  });
});
