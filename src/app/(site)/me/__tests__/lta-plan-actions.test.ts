import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: { email: "member@students.esuhsd.org" } as { email: string } | null,
  setLtaPlan: vi.fn(async () => ({})),
  setLtaRecap: vi.fn(async () => ({})),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getSession: async () => state.session }));
vi.mock("@/lib/data", () => ({ db: { setLtaPlan: state.setLtaPlan, setLtaRecap: state.setLtaRecap } }));

import { saveLtaPlanAction, saveLtaRecapAction } from "../lta-plan-actions";

beforeEach(() => {
  state.session = { email: "member@students.esuhsd.org" };
  state.setLtaPlan.mockClear();
  state.setLtaRecap.mockClear();
});

describe("LTA plan actions", () => {
  it("uses the signed-in member identity for plan and recap", async () => {
    const key = { tableId: "table-1", weekStart: "2026-10-12" };
    expect(await saveLtaPlanAction({ ...key, plan: { activity: "Jenga" } })).toEqual({ ok: true });
    expect(state.setLtaPlan).toHaveBeenCalledWith({ ...key, plan: { activity: "Jenga" }, actorEmail: "member@students.esuhsd.org" });
    expect(await saveLtaRecapAction({ ...key, recap: ["Good turnout"] })).toEqual({ ok: true });
    expect(state.setLtaRecap).toHaveBeenCalledWith({ ...key, recap: ["Good turnout"], actorEmail: "member@students.esuhsd.org" });
  });
  it("refuses signed-out writes", async () => {
    state.session = null;
    expect(await saveLtaPlanAction({ tableId: "table-1", weekStart: "2026-10-12", plan: { activity: "Jenga" } })).toMatchObject({ ok: false });
    expect(state.setLtaPlan).not.toHaveBeenCalled();
  });
});
