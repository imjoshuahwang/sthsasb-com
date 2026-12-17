import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  getSession: vi.fn(),
  db: { searchRoster: vi.fn(), addWalkIn: vi.fn() },
}));
vi.mock("@/lib/auth", () => ({ getSession: state.getSession }));
vi.mock("@/lib/auth/password", () => ({ verifyPassword: vi.fn(), hashPassword: vi.fn(), DUMMY_HASH: "dummy" }));
vi.mock("@/lib/auth/throttle", () => ({ clearLoginThrottleForSupport: vi.fn() }));
vi.mock("@/lib/data", () => ({ db: state.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/data/admin-cache", () => ({
  revalidateAdminReads: vi.fn(), revalidateAdminRoster: vi.fn(), revalidateAdminAudit: vi.fn(),
}));
vi.mock("@/lib/data/public-cache", () => ({
  revalidatePublicBoards: vi.fn(), revalidatePublicOpportunities: vi.fn(), revalidatePublicLeaderboard: vi.fn(),
}));

import { revalidatePath } from "next/cache";
import { revalidatePublicBoards } from "@/lib/data/public-cache";
import { DataRejection, ROSTER_MISSING_MESSAGE } from "@/lib/data/errors";
import { gzRejection } from "@/lib/data/core/signups";
import { addWalkInAction, searchRosterAction } from "../actions";

const STAFF = { isStaff: true, isAdmin: false, role: "staff", email: "advisor@esuhsd.org" };

beforeEach(() => {
  vi.clearAllMocks();
  state.getSession.mockResolvedValue(STAFF);
});

describe("searchRosterAction", () => {
  it("returns the roster matches for a staff session", async () => {
    const matches = [{ email: "ada@students.esuhsd.org", name: "Ada Lovelace" }];
    state.db.searchRoster.mockResolvedValue(matches);
    const r = await searchRosterAction("ada");
    expect(r).toEqual({ ok: true, data: matches });
    expect(state.db.searchRoster).toHaveBeenCalledWith("ada");
  });

  it("refuses a non-staff session before touching data", async () => {
    state.getSession.mockResolvedValue({ ...STAFF, isStaff: false });
    expect((await searchRosterAction("ada")).ok).toBe(false);
    expect(state.db.searchRoster).not.toHaveBeenCalled();
  });
});

describe("addWalkInAction", () => {
  it("creates the walk-in with the actor and refreshes signups and public boards", async () => {
    state.db.addWalkIn.mockResolvedValue({ created: true });
    const r = await addWalkInAction("opp1", "  ada@students.esuhsd.org ");
    expect(r).toEqual({ ok: true, data: { created: true } });
    expect(state.db.addWalkIn).toHaveBeenCalledWith({
      opportunityId: "opp1", studentEmail: "ada@students.esuhsd.org", actor: STAFF.email,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/signups");
    expect(revalidatePublicBoards).toHaveBeenCalled();
  });

  it("reports created false when the student already had a signup", async () => {
    state.db.addWalkIn.mockResolvedValue({ created: false });
    expect(await addWalkInAction("opp1", "ada@students.esuhsd.org")).toEqual({ ok: true, data: { created: false } });
  });

  it("surfaces 'Event is full' when the event has no room", async () => {
    state.db.addWalkIn.mockRejectedValue(gzRejection("GZ025"));
    expect(await addWalkInAction("opp1", "ada@students.esuhsd.org")).toEqual({ ok: false, error: "Event is full" });
    expect(revalidatePublicBoards).not.toHaveBeenCalled();
  });

  it("surfaces the friendly roster message when the student is not on the roster", async () => {
    state.db.addWalkIn.mockRejectedValue(new DataRejection(422, ROSTER_MISSING_MESSAGE));
    expect(await addWalkInAction("opp1", "nobody@students.esuhsd.org")).toEqual({ ok: false, error: ROSTER_MISSING_MESSAGE });
  });

  it("refuses a non-staff session before touching data", async () => {
    state.getSession.mockResolvedValue({ ...STAFF, isStaff: false });
    expect((await addWalkInAction("opp1", "ada@students.esuhsd.org")).ok).toBe(false);
    expect(state.db.addWalkIn).not.toHaveBeenCalled();
  });

  it("rejects empty arguments before touching data", async () => {
    expect((await addWalkInAction("", "ada@students.esuhsd.org")).ok).toBe(false);
    expect((await addWalkInAction("opp1", "   ")).ok).toBe(false);
    expect(state.db.addWalkIn).not.toHaveBeenCalled();
  });
});
