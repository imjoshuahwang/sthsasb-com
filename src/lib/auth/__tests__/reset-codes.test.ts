import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ current: null as null | { email: string; isStaff: boolean; isAdmin: boolean } }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getSession: async () => session.current }));
vi.mock("@/app/admin/revalidate", () => ({ revalidateFor: () => {} }));

import { db } from "@/lib/data";
import { redeemResetCodeForStudent } from "../reset-codes";
import { issueResetCodeAction } from "@/app/admin/hours/actions";
import { verifyPassword } from "../password";

const student = "atran12@students.esuhsd.org";
const staff = { email: "teacher@esuhsd.org", isStaff: true, isAdmin: false };
const issue = async () => {
  session.current = staff;
  const r = await issueResetCodeAction(student);
  if (!r.ok) throw new Error(r.error);
  return r.data.code;
};
const redeem = (code: string) => redeemResetCodeForStudent({ email: student, code, newPassword: "brand-new-pw1" });

describe("advisor reset codes", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
  afterEach(() => { vi.useRealTimers(); session.current = null; });

  it("any approved staff can issue; students and signed-out callers cannot", async () => {
    expect((await issueResetCodeAction(student)).ok).toBe(false);
    session.current = { email: student, isStaff: false, isAdmin: false };
    expect((await issueResetCodeAction(student)).ok).toBe(false);
    session.current = staff;
    expect((await issueResetCodeAction(student)).ok).toBe(true);
  });

  it("a right code sets the password once and burns the code", async () => {
    const code = await issue();
    const before = (await db.getAccount(student))!.sessionGeneration;
    await redeem(code);
    const after = (await db.getAccount(student))!;
    expect(await verifyPassword("brand-new-pw1", after.passwordHash)).toBe(true);
    expect(after.sessionGeneration).toBe(before + 1);
    await expect(redeem(code)).rejects.toThrow(/didn't work/);
  });

  it("expires after 15 minutes", async () => {
    const code = await issue();
    vi.setSystemTime(Date.now() + 15 * 60_000 + 1000);
    await expect(redeem(code)).rejects.toThrow(/didn't work/);
  });

  it("locks after 5 wrong codes, even for the right one", async () => {
    const code = await issue();
    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) await expect(redeem(wrong)).rejects.toThrow(/didn't work/);
    await expect(redeem(code)).rejects.toThrow(/didn't work/);
  });

  it("two parallel issues leave exactly one live code", async () => {
    const codes = await Promise.all([issue(), issue()]);
    const results = await Promise.allSettled(codes.map(redeem));
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
  });

  it("refuses non-students", async () => {
    session.current = staff;
    expect((await issueResetCodeAction("phamma@esuhsd.org")).ok).toBe(false);
  });
});
