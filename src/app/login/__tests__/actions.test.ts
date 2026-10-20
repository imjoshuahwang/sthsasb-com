import { beforeEach, describe, expect, it, vi } from "vitest";
const loginState = vi.hoisted(() => ({ getAccount: vi.fn(), getStudentProfile: vi.fn(), createAccount: vi.fn(), setCookie: vi.fn(), verifyPassword: vi.fn(), mintSessionCookie: vi.fn(() => "signed-cookie"), deriveRole: vi.fn(), beginThrottle: vi.fn(async () => ({ allowed: true })), resetThrottle: vi.fn(async () => undefined), redirect: vi.fn((path: string) => { throw new Error(`NEXT_REDIRECT:${path}`); }) }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ set: loginState.setCookie, delete: vi.fn() })), headers: vi.fn(async () => new Headers()) }));
vi.mock("next/navigation", () => ({ redirect: loginState.redirect }));
vi.mock("@/lib/data", () => ({ db: { createAccount: loginState.createAccount, getAccount: loginState.getAccount, getStudentProfile: loginState.getStudentProfile } }));
vi.mock("@/lib/auth", () => ({ allowedStudentDomain: () => "students.esuhsd.org", deriveRole: loginState.deriveRole, isStaffDomainEmail: (email: string) => email.endsWith("@esuhsd.org"), isStudentDomainEmail: (email: string) => email.endsWith("@students.esuhsd.org"), isWellFormedEmail: (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) }));
vi.mock("@/lib/auth/session", () => ({ mintSessionCookie: loginState.mintSessionCookie, sessionCookieOptions: { httpOnly: true }, SESSION_COOKIE: "asb_session" }));
vi.mock("@/lib/auth/password", () => ({ hashPassword: vi.fn(), verifyPassword: loginState.verifyPassword, DUMMY_HASH: "dummy-hash" }));
vi.mock("@/lib/auth/redirect", () => ({ resolveRedirect: () => "/admin" }));
vi.mock("@/lib/auth/throttle", () => ({ beginLoginThrottle: loginState.beginThrottle, resetLoginThrottlePair: loginState.resetThrottle, distributedThrottleEnabled: () => process.env.AUTH_THROTTLE_ENABLED === "true", THROTTLED_MESSAGE: "Too many attempts. Try again in 15 minutes." }));
import { register, signIn } from "../actions";
function form(email: string, password: string) { const data = new FormData(); data.set("email", email); data.set("password", password); data.set("next", ""); return data; }
beforeEach(() => { delete process.env.AUTH_THROTTLE_ENABLED; vi.clearAllMocks(); loginState.verifyPassword.mockResolvedValue(true); });
describe("signIn", () => {
  it("rejects malformed email and overlong passwords before account or scrypt work", async () => { await expect(signIn(undefined, form("not-an-email", "password"))).resolves.toEqual({ error: "Incorrect email or password." }); await expect(signIn(undefined, form("staff@esuhsd.org", "x".repeat(129)))).resolves.toEqual({ error: "Incorrect email or password." }); expect(loginState.getAccount).not.toHaveBeenCalled(); expect(loginState.verifyPassword).not.toHaveBeenCalled(); });
  it("mints an active staff account's exact session generation", async () => { loginState.deriveRole.mockReturnValue("staff"); loginState.getAccount.mockResolvedValue({ email: "staff@esuhsd.org", name: "Advisor", passwordHash: "hash", status: "active", sessionGeneration: 7 }); await expect(signIn(undefined, form("staff@esuhsd.org", "password"))).rejects.toThrow("NEXT_REDIRECT:/admin"); expect(loginState.mintSessionCookie).toHaveBeenCalledWith({ email: "staff@esuhsd.org", name: "Advisor", profileComplete: true, sessionGeneration: 7 }); });
  it("keeps an incomplete student's generation while redirecting directly to welcome", async () => { loginState.deriveRole.mockReturnValue("student"); loginState.getAccount.mockResolvedValue({ email: "student@students.esuhsd.org", name: "Student", passwordHash: "hash", status: "active", sessionGeneration: 9 }); loginState.getStudentProfile.mockResolvedValue(null); await expect(signIn(undefined, form("student@students.esuhsd.org", "password"))).rejects.toThrow("NEXT_REDIRECT:/welcome"); });
  it("does not apply the legacy email-only map after distributed reservation", async () => { process.env.AUTH_THROTTLE_ENABLED = "true"; loginState.deriveRole.mockReturnValue("staff"); loginState.getAccount.mockResolvedValue({ email: "staff@esuhsd.org", name: "Advisor", passwordHash: "hash", status: "active", sessionGeneration: 1 }); loginState.verifyPassword.mockResolvedValue(false); for (let i = 0; i < 10; i++) await expect(signIn(undefined, form("staff@esuhsd.org", "password"))).resolves.toEqual({ error: "Incorrect email or password." }); loginState.verifyPassword.mockResolvedValue(true); await expect(signIn(undefined, form("staff@esuhsd.org", "password"))).rejects.toThrow("NEXT_REDIRECT:/admin"); expect(loginState.beginThrottle).toHaveBeenCalledTimes(11); });
});

function staffForm(inviteCode: string) { const data = new FormData(); data.set("name", "New Advisor"); data.set("email", "new@esuhsd.org"); data.set("password", "password123"); data.set("inviteCode", inviteCode); data.set("next", ""); return data; }
describe("register (staff with ADMIN_SETUP_CODE)", () => {
  beforeEach(() => { process.env.ADMIN_SETUP_CODE = "13579"; loginState.deriveRole.mockReturnValue("staff"); loginState.createAccount.mockResolvedValue({ sessionGeneration: 1 }); });
  it("creates the account and signs the staffer straight into /admin", async () => { await expect(register(undefined, staffForm("13579"))).rejects.toThrow("NEXT_REDIRECT:/admin"); expect(loginState.createAccount).toHaveBeenCalledWith(expect.objectContaining({ email: "new@esuhsd.org", role: "staff" })); expect(loginState.mintSessionCookie).toHaveBeenCalledWith({ email: "new@esuhsd.org", name: "New Advisor", profileComplete: true, sessionGeneration: 1 }); });
  it("rejects a wrong or missing invite code without creating an account", async () => { await expect(register(undefined, staffForm("00000"))).resolves.toEqual({ error: "That invite code isn't right." }); await expect(register(undefined, staffForm(""))).resolves.toEqual({ error: "Staff accounts need the invite code from Mr. Pham." }); expect(loginState.createAccount).not.toHaveBeenCalled(); });
  it("is turned off when ADMIN_SETUP_CODE is unset", async () => { delete process.env.ADMIN_SETUP_CODE; await expect(register(undefined, staffForm("13579"))).resolves.toEqual({ error: "Staff registration is turned off — ask Mr. Pham to set the invite code." }); expect(loginState.createAccount).not.toHaveBeenCalled(); });
});
describe("addresses with no role (fail closed)", () => {
  const NO_ROLE = { error: "That email isn't a school address, so it can't sign in. Use your @students.esuhsd.org or district email." };
  beforeEach(() => { loginState.deriveRole.mockReturnValue(null); });
  it("refuses sign-in with a clear message and mints no cookie", async () => {
    loginState.getAccount.mockResolvedValue({ email: "kid@gmail.com", name: "Kid", passwordHash: "hash", status: "active", sessionGeneration: 1 });
    await expect(signIn(undefined, form("kid@gmail.com", "password"))).resolves.toEqual(NO_ROLE);
    expect(loginState.mintSessionCookie).not.toHaveBeenCalled();
    expect(loginState.setCookie).not.toHaveBeenCalled();
  });
  it("refuses registration without creating an account", async () => {
    const data = new FormData(); data.set("name", "Kid"); data.set("email", "kid@gmail.com"); data.set("password", "password123"); data.set("inviteCode", ""); data.set("next", "");
    await expect(register(undefined, data)).resolves.toEqual({ error: "Use your @students.esuhsd.org school email." });
    expect(loginState.createAccount).not.toHaveBeenCalled();
  });
});
