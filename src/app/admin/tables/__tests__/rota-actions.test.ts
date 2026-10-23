import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  getSession: vi.fn(),
  db: { setRotaTable: vi.fn(), setLtaSkipDate: vi.fn(), swapRotaTables: vi.fn() },
}));
vi.mock("@/lib/auth", () => ({ getSession: state.getSession }));
vi.mock("@/lib/auth/password", () => ({ verifyPassword: vi.fn(), hashPassword: vi.fn(), DUMMY_HASH: "dummy" }));
vi.mock("@/lib/auth/throttle", () => ({ clearLoginThrottleForSupport: vi.fn() }));
vi.mock("@/lib/data", () => ({ db: state.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/data/admin-cache", () => ({ revalidateAdminReads: vi.fn() }));
vi.mock("@/lib/data/public-cache", () => ({ revalidatePublicLeaderboard: vi.fn() }));

import { revalidatePath } from "next/cache";
import { ltaRotaRejection } from "@/lib/data/core/lta-rota";
import { setLtaSkipDateAction, setRotaTableAction, swapRotaTablesAction } from "../actions";

const STAFF = { isStaff: true, isAdmin: false, role: "staff", email: "advisor@esuhsd.org" };

beforeEach(() => {
  vi.clearAllMocks();
  state.getSession.mockResolvedValue(STAFF);
  for (const fn of Object.values(state.db)) fn.mockResolvedValue(undefined);
});

describe("rota actions", () => {
  it("refuse a non-staff session before touching data", async () => {
    state.getSession.mockResolvedValue({ ...STAFF, isStaff: false, role: "student" });
    const results = await Promise.all([
      setRotaTableAction({ weekKey: "2026-10-19", tableId: "t1" }),
      setLtaSkipDateAction({ day: "2026-10-20", skip: true }),
      swapRotaTablesAction({ tableA: "t1", tableB: "t2" }),
    ]);
    for (const r of results) expect(r.ok).toBe(false);
    for (const fn of Object.values(state.db)) expect(fn).not.toHaveBeenCalled();
  });

  it("refuse a signed-out caller", async () => {
    state.getSession.mockResolvedValue(null);
    expect((await setRotaTableAction({ weekKey: "2026-10-19", tableId: null })).ok).toBe(false);
    expect(state.db.setRotaTable).not.toHaveBeenCalled();
  });

  it("setRotaTable passes the actor, accepts null to clear, and revalidates", async () => {
    expect(await setRotaTableAction({ weekKey: "2026-10-19", tableId: "t1" })).toEqual({ ok: true, data: undefined });
    expect(state.db.setRotaTable).toHaveBeenCalledWith({ weekKey: "2026-10-19", tableId: "t1", actor: STAFF.email });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/tables");
    await setRotaTableAction({ weekKey: "2026-10-19", tableId: null });
    expect(state.db.setRotaTable).toHaveBeenLastCalledWith({ weekKey: "2026-10-19", tableId: null, actor: STAFF.email });
  });

  it("setRotaTable only takes a Monday and a non-empty table id", async () => {
    expect(await setRotaTableAction({ weekKey: "2026-10-22", tableId: "t1" }))
      .toEqual({ ok: false, error: "Week must be a Monday, YYYY-MM-DD." });
    expect(await setRotaTableAction({ weekKey: "2026-10-19", tableId: "" }))
      .toEqual({ ok: false, error: "Pick a table." });
    expect(state.db.setRotaTable).not.toHaveBeenCalled();
  });

  it("setLtaSkipDate trims the reason, maps blank to null, and revalidates", async () => {
    expect((await setLtaSkipDateAction({ day: "2026-10-20", skip: true, reason: "  Minimum day " })).ok).toBe(true);
    expect(state.db.setLtaSkipDate).toHaveBeenCalledWith({ day: "2026-10-20", skip: true, reason: "Minimum day", actor: STAFF.email });
    await setLtaSkipDateAction({ day: "2026-10-20", skip: false });
    expect(state.db.setLtaSkipDate).toHaveBeenLastCalledWith({ day: "2026-10-20", skip: false, reason: null, actor: STAFF.email });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/tables");
  });

  it("setLtaSkipDate rejects weekends, bad dates and long reasons", async () => {
    expect(await setLtaSkipDateAction({ day: "2026-10-24", skip: true }))
      .toEqual({ ok: false, error: "Skip day must be a weekday, YYYY-MM-DD." });
    expect((await setLtaSkipDateAction({ day: "nope", skip: true })).ok).toBe(false);
    expect(await setLtaSkipDateAction({ day: "2026-10-20", skip: true, reason: "x".repeat(201) }))
      .toEqual({ ok: false, error: "Reason must be 200 characters or fewer." });
    expect(state.db.setLtaSkipDate).not.toHaveBeenCalled();
  });

  it("swap passes both tables, the optional fromWeek, and the actor", async () => {
    expect((await swapRotaTablesAction({ tableA: "t1", tableB: "t2" })).ok).toBe(true);
    expect(state.db.swapRotaTables).toHaveBeenCalledWith({ tableA: "t1", tableB: "t2", fromWeek: undefined, actor: STAFF.email });
    await swapRotaTablesAction({ tableA: "t1", tableB: "t2", fromWeek: "2026-10-26" });
    expect(state.db.swapRotaTables).toHaveBeenLastCalledWith({ tableA: "t1", tableB: "t2", fromWeek: "2026-10-26", actor: STAFF.email });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/tables");
  });

  it("swap refuses the same table with the GZ195 sentence, before and after the backend", async () => {
    const msg = ltaRotaRejection("GZ195").message;
    expect(await swapRotaTablesAction({ tableA: "t1", tableB: "t1" })).toEqual({ ok: false, error: msg });
    expect(state.db.swapRotaTables).not.toHaveBeenCalled();
    state.db.swapRotaTables.mockRejectedValue(ltaRotaRejection("GZ195"));
    expect(await swapRotaTablesAction({ tableA: "t1", tableB: "t2" })).toEqual({ ok: false, error: msg });
  });

  it("swap rejects a non-Monday fromWeek and surfaces a missing table", async () => {
    expect((await swapRotaTablesAction({ tableA: "t1", tableB: "t2", fromWeek: "2026-10-22" })).ok).toBe(false);
    expect(state.db.swapRotaTables).not.toHaveBeenCalled();
    state.db.swapRotaTables.mockRejectedValue(ltaRotaRejection("GZ191"));
    expect(await swapRotaTablesAction({ tableA: "t1", tableB: "t2" })).toEqual({ ok: false, error: "That table doesn't exist." });
  });

  it("hides unexpected backend failures behind the fallback", async () => {
    state.db.setRotaTable.mockRejectedValue(new Error("pg exploded: secret"));
    expect(await setRotaTableAction({ weekKey: "2026-10-19", tableId: "t1" }))
      .toEqual({ ok: false, error: "Couldn't update the rota." });
  });
});
