import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ setReflection: vi.fn(), session: { email: "a1@students.sths.org" } as { email: string } | null }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/data", () => ({ db: { setReflection: m.setReflection } }));
vi.mock("@/lib/auth", () => ({ getSession: async () => m.session }));

import { gzRejection } from "@/lib/data/core/signups";
import { saveShiftReflection } from "../actions";

beforeEach(() => { m.setReflection.mockReset(); m.session = { email: "a1@students.sths.org" }; });

describe("saveShiftReflection", () => {
  it("writes as the session student, never a caller-supplied email", async () => {
    m.setReflection.mockResolvedValue({ reflection: "Fun", reflectedAt: "2026-10-22T00:00:00Z" });
    expect(await saveShiftReflection("s1", "Fun")).toEqual({ ok: true, reflection: "Fun" });
    expect(m.setReflection).toHaveBeenCalledWith({ signupId: "s1", studentEmail: "a1@students.sths.org", text: "Fun" });
  });

  it("refuses without a session", async () => {
    m.session = null;
    expect(await saveShiftReflection("s1", "x")).toEqual({ ok: false, message: "You're not signed in." });
    expect(m.setReflection).not.toHaveBeenCalled();
  });

  it.each([
    ["GZ022", "You can only reflect on a shift you attended."],
    ["GZ023", "Reflections close 7 days after the shift."],
    ["GZ024", "Keep it to 280 characters."],
  ] as const)("maps %s to a short friendly message", async (code, message) => {
    m.setReflection.mockRejectedValue(gzRejection(code));
    expect(await saveShiftReflection("s1", "x")).toEqual({ ok: false, message });
  });

  it("hides unexpected failures", async () => {
    m.setReflection.mockRejectedValue(new Error("pg exploded"));
    expect(await saveShiftReflection("s1", "x")).toEqual({ ok: false, message: "Couldn't save that." });
  });
});
