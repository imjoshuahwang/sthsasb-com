import { beforeEach, describe, expect, it, vi } from "vitest";
import { DataRejection } from "@/lib/data/errors";

const s = vi.hoisted(() => ({
  getSession: vi.fn(), verifyPassword: vi.fn(), revalidatePath: vi.fn(),
  db: {} as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock("@/lib/auth", () => ({ getSession: s.getSession }));
vi.mock("@/lib/auth/password", () => ({ verifyPassword: s.verifyPassword, hashPassword: vi.fn(), DUMMY_HASH: "dummy" }));
vi.mock("@/lib/auth/throttle", () => ({ clearLoginThrottleForSupport: vi.fn() }));
vi.mock("@/lib/data", () => ({ db: new Proxy(s.db, { get: (t, n) => (t[String(n)] ??= vi.fn()) }) }));
vi.mock("next/cache", () => ({ revalidatePath: s.revalidatePath }));
vi.mock("@/lib/data/admin-cache", () => ({
  revalidateAdminRoster: vi.fn(), revalidateAdminTriage: vi.fn(),
  revalidateAdminAudit: vi.fn(), revalidateAdminReads: vi.fn(),
}));
vi.mock("@/lib/data/public-cache", () => ({
  revalidatePublicLeaderboard: vi.fn(), revalidatePublicOpportunities: vi.fn(), revalidatePublicBoards: vi.fn(),
}));

import { bulkAdjustHoursAction, undoHoursBatchAction } from "../hours/actions";
import { permanentlyDeleteStudentAction, restoreStudentAction, renameStudentAction } from "../students/actions";
import { resolveTriageCardAction } from "../triage/actions";
import { revalidateFor } from "../revalidate";
import { signUpForOpportunity, cancelMySignup } from "@/components/student/actions";

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(s.db)) delete s.db[k];
  for (const k of ["permanentlyDeleteStudent", "setAccountName"]) s.db[k] = vi.fn();
  s.getSession.mockResolvedValue({ isStaff: true, isAdmin: true, email: "staff@esuhsd.org", name: "Staff" });
  s.verifyPassword.mockResolvedValue(false);
});

describe("passwords", () => {
  it("wrong password returns exactly 'Incorrect password.'", async () => {
    s.db.getAccount = vi.fn(async () => ({ passwordHash: "h", name: "Ann" }));
    expect(await restoreStudentAction("a@x.org", "bad")).toEqual({ ok: false, error: "Incorrect password." });
  });
  it("permanent delete is rejected without the password", async () => {
    s.db.getAccount = vi.fn(async () => ({ passwordHash: "h", name: "Ann" }));
    const r = await permanentlyDeleteStudentAction("a@x.org", "Ann", "");
    expect(r).toEqual({ ok: false, error: "Incorrect password." });
    expect(s.db.permanentlyDeleteStudent).not.toHaveBeenCalled();
  });
  it("permanent delete proceeds with the password and name", async () => {
    s.verifyPassword.mockResolvedValue(true);
    s.db.getAccount = vi.fn(async () => ({ passwordHash: "h", name: "Ann" }));
    expect((await permanentlyDeleteStudentAction("A@x.org", "ann", "pw")).ok).toBe(true);
    expect(s.db.permanentlyDeleteStudent).toHaveBeenCalledWith({ email: "a@x.org", actor: "staff@esuhsd.org" });
  });
});

describe("target email", () => {
  it("is verified to exist before a mutation", async () => {
    s.db.getAccount = vi.fn(async () => null);
    const r = await renameStudentAction("ghost@x.org", "New");
    expect(r).toEqual({ ok: false, error: "No account found for that student." });
    expect(s.db.setAccountName).not.toHaveBeenCalled();
  });
});

describe("bulk adjust", () => {
  it("makes one RPC call with one batch id and returns it", async () => {
    s.db.adjustHoursBulk = vi.fn(async ({ batchId }: { batchId: string }) => ({ batchId, inserted: 2, replayed: false }));
    const r = await bulkAdjustHoursAction([{ email: "ok@x.org", name: "Ok" }, { email: "Bad@x.org", name: "Bad" }, { email: "ok@x.org", name: "Ok" }], 1, " hi ");
    expect(s.db.adjustHoursBulk).toHaveBeenCalledTimes(1);
    expect(s.db.adjustHours).toBeUndefined();
    const arg = s.db.adjustHoursBulk.mock.calls[0][0];
    expect(arg).toMatchObject({ emails: ["ok@x.org", "bad@x.org"], hours: 1, note: "hi", actor: "staff@esuhsd.org" });
    expect(arg.batchId).toMatch(/^[0-9a-f-]{36}$/);
    expect(r).toMatchObject({ ok: true, data: { batchId: arg.batchId, successCount: 2 } });
  });
  it("uses a fresh batch id per submission", async () => {
    s.db.adjustHoursBulk = vi.fn(async ({ batchId }: { batchId: string }) => ({ batchId, inserted: 1, replayed: false }));
    await bulkAdjustHoursAction([{ email: "a@x.org", name: "A" }], 1, "");
    await bulkAdjustHoursAction([{ email: "a@x.org", name: "A" }], 1, "");
    const [x, y] = s.db.adjustHoursBulk.mock.calls.map((c) => c[0].batchId);
    expect(x).not.toBe(y);
  });
  it("surfaces a rejection and rejects non-staff", async () => {
    s.db.adjustHoursBulk = vi.fn(async () => { throw new DataRejection(400, "Not on the roster: z@x.org"); });
    expect(await bulkAdjustHoursAction([{ email: "z@x.org", name: "Z" }], 1, "")).toEqual({ ok: false, error: "Not on the roster: z@x.org" });
    s.getSession.mockResolvedValue({ isStaff: false, isAdmin: false, email: "k@x.org", name: "K" });
    s.db.adjustHoursBulk.mockClear();
    expect((await bulkAdjustHoursAction([{ email: "z@x.org", name: "Z" }], 1, "")).ok).toBe(false);
    expect(s.db.adjustHoursBulk).not.toHaveBeenCalled();
  });
});

describe("undo hours batch", () => {
  it("calls undo with the batch id and reports voided", async () => {
    s.db.undoHoursBatch = vi.fn(async () => ({ voided: 3 }));
    const r = await undoHoursBatchAction("b-1");
    expect(s.db.undoHoursBatch).toHaveBeenCalledWith({ batchId: "b-1", actor: "staff@esuhsd.org" });
    expect(r).toEqual({ ok: true, data: { voided: 3 } });
  });
  it("surfaces a rejection and rejects non-staff", async () => {
    s.db.undoHoursBatch = vi.fn(async () => { throw new DataRejection(400, "Already undone."); });
    expect(await undoHoursBatchAction("b-1")).toEqual({ ok: false, error: "Already undone." });
    s.getSession.mockResolvedValue({ isStaff: false, isAdmin: false, email: "k@x.org", name: "K" });
    s.db.undoHoursBatch.mockClear();
    expect((await undoHoursBatchAction("b-1")).ok).toBe(false);
    expect(s.db.undoHoursBatch).not.toHaveBeenCalled();
  });
});

describe("triage kind", () => {
  it("is derived from cardId, not caller input", async () => {
    s.db.resolveTriageCard = vi.fn(async () => ({ ok: true, message: "m" }));
    s.db.listTriageCards = vi.fn(async () => []);
    const { revalidatePublicLeaderboard } = await import("@/lib/data/public-cache");
    // caller claims "staffing" for an attendance card: leaderboard must still refresh
    await resolveTriageCardAction({ cardId: "att:1", decision: "yes", kind: "staffing" } as never);
    expect(revalidatePublicLeaderboard).toHaveBeenCalled();
    vi.mocked(revalidatePublicLeaderboard).mockClear();
    await resolveTriageCardAction({ cardId: "staff:1", decision: "yes", kind: "attendance" } as never);
    expect(revalidatePublicLeaderboard).not.toHaveBeenCalled();
  });
});

describe("revalidateFor", () => {
  it("student area refreshes that student's page", () => {
    revalidateFor("students", { email: "a@x.org" });
    expect(s.revalidatePath).toHaveBeenCalledWith("/admin/students/a%40x.org");
    expect(s.revalidatePath).toHaveBeenCalledWith("/admin/audit");
  });
  it("hours area refreshes hours and audit", () => {
    revalidateFor("hours");
    expect(s.revalidatePath).toHaveBeenCalledWith("/admin/hours");
  });
});

describe("student signup/cancel errors", () => {
  it("hide non-rejection errors and pass rejections", async () => {
    s.getSession.mockResolvedValue({ email: "s@x.org", name: "S" });
    s.db.signUp = vi.fn(async () => { throw new Error("relation \"signups\" does not exist"); });
    expect(await signUpForOpportunity("o1")).toEqual({ ok: false, reason: "error", message: "Couldn't sign you up." });
    s.db.signUp = vi.fn(async () => { throw new DataRejection(409, "This shift is full."); });
    expect(await signUpForOpportunity("o1")).toEqual({ ok: false, reason: "error", message: "This shift is full." });
    s.db.cancelSignup = vi.fn(async () => { throw new Error("pg: secret"); });
    expect(await cancelMySignup("s1", "o1")).toEqual({ ok: false, message: "Couldn't cancel that signup." });
  });
});
