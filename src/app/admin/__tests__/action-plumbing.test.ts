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
import { approveAllHoursRequestsAction, resolveTriageCardAction, undoTriageBatchAction } from "../triage/actions";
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
  const ID = "123e4567-e89b-42d3-a456-426614174000";
  it("makes one RPC call with the caller's batch id and returns it", async () => {
    s.db.adjustHoursBulk = vi.fn(async ({ batchId }: { batchId: string }) => ({ batchId, inserted: 2, entryCount: 2, replayed: false }));
    const r = await bulkAdjustHoursAction(ID, [{ email: "ok@x.org", name: "Ok" }, { email: "Bad@x.org", name: "Bad" }, { email: "ok@x.org", name: "Ok" }], 1, " hi ");
    expect(s.db.adjustHoursBulk).toHaveBeenCalledTimes(1);
    expect(s.db.adjustHours).toBeUndefined();
    expect(s.db.adjustHoursBulk.mock.calls[0][0]).toMatchObject({ batchId: ID, emails: ["ok@x.org", "bad@x.org"], hours: 1, note: "hi", actor: "staff@esuhsd.org" });
    expect(r).toMatchObject({ ok: true, data: { batchId: ID, successCount: 2 } });
  });
  it("rejects an invalid batch id without calling the db", async () => {
    s.db.adjustHoursBulk = vi.fn();
    for (const bad of ["", "nope", "123e4567-e89b-12d3-a456-42661417400"]) {
      expect((await bulkAdjustHoursAction(bad, [{ email: "a@x.org", name: "A" }], 1, "")).ok).toBe(false);
    }
    expect(s.db.adjustHoursBulk).not.toHaveBeenCalled();
  });
  it("a retry with the same batch id is replayed: inserts nothing, reports the original batch", async () => {
    const seen = new Set<string>();
    s.db.adjustHoursBulk = vi.fn(async ({ batchId }: { batchId: string }) => {
      const replayed = seen.has(batchId); seen.add(batchId);
      return { batchId, inserted: replayed ? 0 : 1, entryCount: 1, replayed };
    });
    const sel = [{ email: "a@x.org", name: "A" }];
    expect(await bulkAdjustHoursAction(ID, sel, 1, "")).toMatchObject({ ok: true, data: { successCount: 1, replayed: false } });
    expect(await bulkAdjustHoursAction(ID, sel, 1, "")).toMatchObject({ ok: true, data: { batchId: ID, successCount: 1, replayed: true } });
  });
  it("surfaces a rejection and rejects non-staff", async () => {
    s.db.adjustHoursBulk = vi.fn(async () => { throw new DataRejection(400, "Not on the roster: z@x.org"); });
    expect(await bulkAdjustHoursAction(ID, [{ email: "z@x.org", name: "Z" }], 1, "")).toEqual({ ok: false, error: "Not on the roster: z@x.org" });
    s.getSession.mockResolvedValue({ isStaff: false, isAdmin: false, email: "k@x.org", name: "K" });
    s.db.adjustHoursBulk.mockClear();
    expect((await bulkAdjustHoursAction(ID, [{ email: "z@x.org", name: "Z" }], 1, "")).ok).toBe(false);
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

describe("triage bulk approve", () => {
  it("approves each hours request under one batch id and undoes exactly those rows", async () => {
    s.db.resolveTriageCard = vi.fn(async ({ cardId }: { cardId: string }) => ({ ok: true, message: "m", historyId: `h-${cardId}` }));
    s.db.listTriageCards = vi.fn(async () => []);
    s.db.undoTriageDecision = vi.fn(async () => ({ ok: true, message: "Undone" }));
    const r = await approveAllHoursRequestsAction({ cardIds: ["hoursreq:a", "hoursreq:b"], batchId: "batch-1" });
    expect(r.ok && r.data.historyIds).toEqual(["h-hoursreq:a", "h-hoursreq:b"]);
    expect(s.db.resolveTriageCard).toHaveBeenCalledTimes(2);
    expect(s.db.resolveTriageCard).toHaveBeenCalledWith(
      { cardId: "hoursreq:a", decision: "yes", actor: "staff@esuhsd.org", sessionId: "batch-1" });
    const u = await undoTriageBatchAction(["h-hoursreq:a", "h-hoursreq:b"]);
    expect(u.ok && u.data.message).toBe("Undid 2 approvals");
    expect(s.db.undoTriageDecision).toHaveBeenCalledTimes(2);
  });
  it("refuses cards that are not hours requests", async () => {
    s.db.resolveTriageCard = vi.fn();
    const r = await approveAllHoursRequestsAction({ cardIds: ["hoursreq:a", "att:1"], batchId: "b" });
    expect(r.ok).toBe(false);
    expect(s.db.resolveTriageCard).not.toHaveBeenCalled();
  });
  it("reports rows that could not be approved", async () => {
    s.db.resolveTriageCard = vi.fn(async ({ cardId }: { cardId: string }) =>
      cardId === "hoursreq:b" ? { ok: false, message: "That request is gone." } : { ok: true, message: "m", historyId: "h1" });
    s.db.listTriageCards = vi.fn(async () => []);
    const r = await approveAllHoursRequestsAction({ cardIds: ["hoursreq:a", "hoursreq:b"], batchId: "b" });
    expect(r.ok && r.data.message).toBe("Approved 1, skipped 1 that changed");
  });
  it("a throw on one row is skipped and the earlier and later approvals still come back for undo", async () => {
    s.db.resolveTriageCard = vi.fn(async ({ cardId }: { cardId: string }) => {
      if (cardId === "hoursreq:b") throw new Error("connection reset");
      return { ok: true, message: "m", historyId: `h-${cardId}` };
    });
    s.db.listTriageCards = vi.fn(async () => [{ id: "hoursreq:b" }]);
    const r = await approveAllHoursRequestsAction({ cardIds: ["hoursreq:a", "hoursreq:b", "hoursreq:c"], batchId: "b" });
    expect(r.ok && r.data.historyIds).toEqual(["h-hoursreq:a", "h-hoursreq:c"]);
    expect(r.ok && r.data.message).toBe("Approved 2, skipped 1 that changed");
    expect(r.ok && r.data.cards).toEqual([{ id: "hoursreq:b" }]);
  });
  it("fails cleanly when every row throws", async () => {
    s.db.resolveTriageCard = vi.fn(async () => { throw new Error("down"); });
    const r = await approveAllHoursRequestsAction({ cardIds: ["hoursreq:a", "hoursreq:b"], batchId: "b" });
    expect(r.ok).toBe(false);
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
