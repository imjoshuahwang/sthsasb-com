import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ current: null as null | { email: string; isStaff: boolean; isAdmin: boolean } }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getSession: async () => session.current }));
const throttle = vi.hoisted(() => ({ allowed: true }));
vi.mock("../throttle", async (orig) => ({ ...(await orig<typeof import("../throttle")>()), beginLoginThrottle: async () => ({ allowed: throttle.allowed }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("NEXT_REDIRECT"); } }));
vi.mock("@/app/admin/revalidate", () => ({ revalidateFor: () => {} }));

import { db } from "@/lib/data";
import { REQUIRED_ADMIN_EMAILS } from "@/lib/students";
const ADMIN = REQUIRED_ADMIN_EMAILS[0];
import { redeemResetCodeForStudent, hashResetCode } from "../reset-codes";
import { THROTTLED_MESSAGE } from "../throttle";
import { store } from "@/lib/data/mock/store";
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
    expect((await issueResetCodeAction(ADMIN)).ok).toBe(false);
  });

  it("stores only an HMAC of the code, never the code", async () => {
    const code = await issue();
    const rows = store().resetCodes.filter((r) => r.email === student);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.codeHash).not.toContain(code);
      expect(r.codeHash).toHaveLength(64);
    }
    expect(rows.at(-1)!.codeHash).toBe(hashResetCode(student, code).toString("hex"));
  });

  it("audits both issue and use", async () => {
    const code = await issue();
    await redeem(code);
    const actions = (await db.listAudit(500)).map((a) => a.action);
    expect(actions).toContain("account.reset_code_issued");
    expect(actions).toContain("account.reset_code_used");
  });

  it("fails closed in production when RESET_CODE_PEPPER is unset", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RESET_CODE_PEPPER", "");
    try { expect(() => hashResetCode(student, "123456")).toThrow(/RESET_CODE_PEPPER/); }
    finally { vi.unstubAllEnvs(); }
  });

  it("student redeem form is blocked while the sign-in throttle is closed", async () => {
    const { redeemResetCode } = await import("@/app/login/reset/actions");
    const code = await issue();
    const fd = new FormData();
    fd.set("email", student); fd.set("code", code); fd.set("password", "brand-new-pw1");
    throttle.allowed = false;
    try { expect(await redeemResetCode(undefined, fd)).toEqual({ error: THROTTLED_MESSAGE }); }
    finally { throttle.allowed = true; }
    await expect(redeem(code)).resolves.toBeUndefined();
  });

  it("refuses redeem after the student was promoted to staff", async () => {
    const code = await issue();
    const before = (await db.getAccount(student))!;
    store().accounts.set(student, { ...before, role: "staff" });
    try {
      await expect(redeem(code)).rejects.toThrow(/didn't work/);
      expect((await db.getAccount(student))!.passwordHash).toBe(before.passwordHash);
    } finally { store().accounts.set(student, before); }
  });

  it("redeem form refuses in production when the distributed throttle is off", async () => {
    const { redeemResetCode } = await import("@/app/login/reset/actions");
    const code = await issue();
    const fd = new FormData();
    fd.set("email", student); fd.set("code", code); fd.set("password", "brand-new-pw1");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_THROTTLE_ENABLED", "false");
    try { expect(await redeemResetCode(undefined, fd)).toEqual({ error: "Something went wrong. Try again." }); }
    finally { vi.unstubAllEnvs(); }
    await expect(redeem(code)).resolves.toBeUndefined();
  });

  it("lowercases the audit actor on issue", async () => {
    session.current = { ...staff, email: "Teacher@ESUHSD.org" };
    await issueResetCodeAction(student);
    const entry = (await db.listAudit(500)).find((a) => a.action === "account.reset_code_issued")!;
    expect(entry.actor).toBe("teacher@esuhsd.org");
  });
});
