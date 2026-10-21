import { describe, expect, it, vi } from "vitest";
import { countRevertFrom, runRevert } from "../triage-revert";

describe("runRevert", () => {
  it("toasts the server message and calls onDone on success", async () => {
    const notify = { success: vi.fn(), error: vi.fn() };
    const onDone = vi.fn();
    const result = await runRevert(async () => ({ ok: true, data: { message: "Reverted 2." } }), {
      fallback: "Couldn't revert.",
      notify,
      onDone,
    });
    expect(result.ok).toBe(true);
    expect(notify.success).toHaveBeenCalledWith("Reverted 2.");
    expect(onDone).toHaveBeenCalledWith({ message: "Reverted 2." });
  });

  it("surfaces the server's honest error and skips onDone", async () => {
    const notify = { success: vi.fn(), error: vi.fn() };
    const onDone = vi.fn();
    await runRevert(async () => ({ ok: false, error: "Already reverted." }), { fallback: "x", notify, onDone });
    expect(notify.error).toHaveBeenCalledWith("Already reverted.");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("uses the fallback when the action throws", async () => {
    const notify = { success: vi.fn(), error: vi.fn() };
    const result = await runRevert(
      async () => {
        throw new Error("network");
      },
      { fallback: "Couldn't revert that.", notify },
    );
    expect(result.ok).toBe(false);
    expect(notify.error).toHaveBeenCalledWith("Couldn't revert that.");
  });
});

describe("countRevertFrom", () => {
  const list = [
    { id: "c", revertedAt: null },
    { id: "b", revertedAt: "2026-10-20T10:00:00Z" },
    { id: "a", revertedAt: null },
  ];
  it("counts the row and every not-yet-reverted newer row (list is newest first)", () => {
    expect(countRevertFrom(list, "a")).toBe(2);
    expect(countRevertFrom(list, "c")).toBe(1);
    expect(countRevertFrom(list, "missing")).toBe(0);
  });
});
