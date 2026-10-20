import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
const state = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getSession: state.getSession }));
import { ActionError, actionErrorMessage, requireAdmin, requireStaff, staffAction } from "..";

const staff = { isStaff: true, isAdmin: false, email: "t@esuhsd.org" };
beforeEach(() => { vi.clearAllMocks(); state.getSession.mockResolvedValue(staff); });

describe("guards", () => {
  it("requireStaff rejects no session and students, returns staff", async () => {
    state.getSession.mockResolvedValue(null);
    await expect(requireStaff()).rejects.toThrow("Not signed in as ASB staff.");
    state.getSession.mockResolvedValue({ isStaff: false, isAdmin: false });
    await expect(requireStaff("nope")).rejects.toThrow("nope");
    state.getSession.mockResolvedValue(staff);
    await expect(requireStaff()).resolves.toBe(staff);
  });
  it("requireAdmin rejects plain staff", async () => {
    await expect(requireAdmin("admins only")).rejects.toThrow("admins only");
  });
});

describe("staffAction", () => {
  it("wraps data, passes the session", async () => {
    await expect(staffAction("f", async (s) => s.email)).resolves.toEqual({ ok: true, data: "t@esuhsd.org" });
  });
  it("skips fn when the guard fails and uses the fallback", async () => {
    state.getSession.mockResolvedValue(null);
    const fn = vi.fn();
    await expect(staffAction("fallback", fn)).resolves.toEqual({ ok: false, error: "fallback" });
    expect(fn).not.toHaveBeenCalled();
  });
  it("surfaces the first ZodError message", async () => {
    const r = await staffAction("f", async () => z.object({ n: z.number().min(1, "Too small.") }).parse({ n: 0 }));
    expect(r).toEqual({ ok: false, error: "Too small." });
  });
  it("accepts a custom guard", async () => {
    const guard = vi.fn().mockRejectedValue(new Error("x"));
    expect(await staffAction("f", async () => 1, { guard })).toEqual({ ok: false, error: "f" });
  });
  it("surfaces an ActionError message verbatim", async () => {
    const r = await staffAction("f", async () => { throw new ActionError("Exact text."); });
    expect(r).toEqual({ ok: false, error: "Exact text." });
  });
  it("actionErrorMessage falls back for unknown errors", () => {
    expect(actionErrorMessage(new Error("secret"), "safe")).toBe("safe");
  });
});
