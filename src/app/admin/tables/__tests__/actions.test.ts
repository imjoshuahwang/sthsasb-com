import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  getSession: vi.fn(),
  db: {
    createTable: vi.fn(), renameTable: vi.fn(), deleteTable: vi.fn(),
    addTableMember: vi.fn(), removeTableMember: vi.fn(), setLtaStatus: vi.fn(), setTableLeaderboardVisible: vi.fn(),
  },
}));
vi.mock("@/lib/auth", () => ({ getSession: state.getSession }));
vi.mock("@/lib/auth/password", () => ({ verifyPassword: vi.fn(), hashPassword: vi.fn(), DUMMY_HASH: "dummy" }));
vi.mock("@/lib/auth/throttle", () => ({ clearLoginThrottleForSupport: vi.fn() }));
vi.mock("@/lib/data", () => ({ db: state.db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/data/admin-cache", () => ({ revalidateAdminReads: vi.fn() }));
vi.mock("@/lib/data/public-cache", () => ({ revalidatePublicLeaderboard: vi.fn() }));

import { revalidatePath } from "next/cache";
import { DataRejection } from "@/lib/data/errors";
import {
  addTableMemberAction, createTableAction, deleteTableAction,
  removeTableMemberAction, renameTableAction, setLtaStatusAction, setTableLeaderboardVisibleAction,
} from "../actions";

const STAFF = { isStaff: true, isAdmin: false, role: "staff", email: "advisor@esuhsd.org" };

beforeEach(() => {
  vi.clearAllMocks();
  state.getSession.mockResolvedValue(STAFF);
  for (const fn of Object.values(state.db)) fn.mockResolvedValue(undefined);
});

describe("table actions", () => {
  it("refuse a non-staff session before touching data", async () => {
    state.getSession.mockResolvedValue({ ...STAFF, isStaff: false });
    const results = await Promise.all([
      createTableAction({ name: "Blue" }),
      renameTableAction({ id: "t1", name: "Red" }),
      deleteTableAction({ id: "t1" }),
      addTableMemberAction({ tableId: "t1", studentEmail: "a@students.esuhsd.org" }),
      removeTableMemberAction({ tableId: "t1", studentEmail: "a@students.esuhsd.org" }),
      setLtaStatusAction({ tableId: "t1", weekKey: "2026-10-19", done: true }),
      setTableLeaderboardVisibleAction(false),
    ]);
    for (const r of results) expect(r.ok).toBe(false);
    for (const fn of Object.values(state.db)) expect(fn).not.toHaveBeenCalled();
  });

  it("create trims the name, passes the actor, and revalidates the page", async () => {
    state.db.createTable.mockResolvedValue({ id: "t1", name: "Blue", members: [] });
    const r = await createTableAction({ name: "  Blue " });
    expect(r).toEqual({ ok: true, data: undefined });
    expect(state.db.createTable).toHaveBeenCalledWith({ name: "Blue", actor: STAFF.email });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/tables");
  });

  it("rejects an empty or over-long name with a readable message", async () => {
    const empty = await createTableAction({ name: "   " });
    expect(empty).toEqual({ ok: false, error: "Give the table a name." });
    const long = await renameTableAction({ id: "t1", name: "x".repeat(41) });
    expect(long).toEqual({ ok: false, error: "Table name must be 1 to 40 characters." });
    expect(state.db.createTable).not.toHaveBeenCalled();
    expect(state.db.renameTable).not.toHaveBeenCalled();
  });

  it("lowercases the member email and surfaces the backend's refusal", async () => {
    state.db.addTableMember.mockRejectedValue(new DataRejection(409, "That student is already at a table."));
    const r = await addTableMemberAction({ tableId: "t1", studentEmail: "A@Students.esuhsd.org" });
    expect(state.db.addTableMember).toHaveBeenCalledWith({ tableId: "t1", studentEmail: "a@students.esuhsd.org", actor: STAFF.email });
    expect(r).toEqual({ ok: false, error: "That student is already at a table." });
  });

  it("rejects a bad email", async () => {
    const r = await removeTableMemberAction({ tableId: "t1", studentEmail: "nope" });
    expect(r.ok).toBe(false);
    expect(state.db.removeTableMember).not.toHaveBeenCalled();
  });

  it("advisor can hide and show the table leaderboard", async () => {
    expect((await setTableLeaderboardVisibleAction(false)).ok).toBe(true);
    expect(state.db.setTableLeaderboardVisible).toHaveBeenCalledWith({ visible: false, actor: STAFF.email });
    expect(revalidatePath).toHaveBeenCalledWith("/leaderboard");
    expect((await setTableLeaderboardVisibleAction(true)).ok).toBe(true);
    expect(state.db.setTableLeaderboardVisible).toHaveBeenCalledWith({ visible: true, actor: STAFF.email });
  });

  it("setLtaStatus only takes a Monday and never carries hours", async () => {
    const bad = await setLtaStatusAction({ tableId: "t1", weekKey: "2026-10-22", done: true });
    expect(bad).toEqual({ ok: false, error: "Week must be a Monday, YYYY-MM-DD." });
    const ok = await setLtaStatusAction({ tableId: "t1", weekKey: "2026-10-19", done: true });
    expect(ok.ok).toBe(true);
    expect(state.db.setLtaStatus).toHaveBeenCalledWith({ tableId: "t1", weekKey: "2026-10-19", done: true, actor: STAFF.email });
  });
});
