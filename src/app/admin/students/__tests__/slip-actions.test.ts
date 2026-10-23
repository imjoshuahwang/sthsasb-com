import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  setSlip: vi.fn(async () => {}),
  setSlipMany: vi.fn(async (input: { emails: string[] }) => ({ updated: input.emails.length })),
}));

vi.mock("@/lib/data", () => ({ db: h }));
vi.mock("@/lib/actions", () => ({
  ActionError: class extends Error {},
  staffAction: async (_m: string, fn: (s: { email: string }) => Promise<unknown>) => {
    try { return { ok: true, data: await fn({ email: "a@b.c" }) }; } catch (e) { return { ok: false, error: (e as Error).message }; }
  },
}));
vi.mock("../../revalidate", () => ({ revalidateFor: vi.fn() }));
import { setPermissionSlipAction, setPermissionSlipsAction } from "../slip-actions";

beforeEach(() => vi.clearAllMocks());

describe("permission slip actions", () => {
  it("bulk marks every email received and returns the count", async () => {
    const r = await setPermissionSlipsAction({ emails: ["a@x.org", "b@x.org"], onFile: true });
    expect(r).toEqual({ ok: true, data: { updated: 2 } });
    expect(h.setSlipMany).toHaveBeenCalledWith({ emails: ["a@x.org", "b@x.org"], onFile: true, actor: "a@b.c" });
  });
  it("bulk refuses an empty selection", async () => {
    expect((await setPermissionSlipsAction({ emails: [], onFile: true })).ok).toBe(false);
    expect(h.setSlipMany).not.toHaveBeenCalled();
  });
  it("single toggle passes the new state", async () => {
    await setPermissionSlipAction({ email: "a@x.org", onFile: false });
    expect(h.setSlip).toHaveBeenCalledWith({ email: "a@x.org", onFile: false, actor: "a@b.c" });
  });
});
