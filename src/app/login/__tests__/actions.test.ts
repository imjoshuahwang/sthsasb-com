import { beforeEach, describe, expect, it, vi } from "vitest";
const loginState = vi.hoisted(() => ({ getAccount: vi.fn(), getStudentProfile: vi.fn(), matchRoster: vi.fn(), rosterIdentity: vi.fn(), hasRosterRow: vi.fn(async () => true), createAccount: vi.fn(), setCookie: vi.fn(), verifyPassword: vi.fn(), mintSessionCookie: vi.fn(() => "signed-cookie"), deriveRole: vi.fn(), beginThrottle: vi.fn(async () => ({ allowed: true })), resetThrottle: vi.fn(async () => undefined), emitForSubject: vi.fn(), address: vi.fn(() => "192.0.2.1"), verifySession: vi.fn(), getCookie: vi.fn(), bump: vi.fn(async () => undefined), redirect: vi.fn((path: string) => { throw new Error(`NEXT_REDIRECT:${path}`); }) }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ set: loginState.setCookie, delete: vi.fn(), get: loginState.getCookie })), headers: vi.fn(async () => new Headers()) }));
vi.mock("next/navigation", () => ({ redirect: loginState.redirect }));
vi.mock("@/lib/data", () => ({ db: { createAccount: loginState.createAccount, getAccount: loginState.getAccount, getStudentProfile: loginState.getStudentProfile, matchRoster: loginState.matchRoster, rosterIdentity: loginState.rosterIdentity, hasRosterRow: loginState.hasRosterRow, bumpSessionGeneration: loginState.bump } }));
vi.mock("@/lib/ops/events", () => ({ emitOperationalEvent: vi.fn(), emitOperationalEventForSubject: loginState.emitForSubject, normalizeOperationalError: () => "unknown" }));
vi.mock("@/lib/auth", () => ({ allowedStudentDomain: () => "students.esuhsd.org", deriveRole: loginState.deriveRole, isStaffDomainEmail: (email: string) => email.endsWith("@esuhsd.org"), isStudentDomainEmail: (email: string) => email.endsWith("@students.esuhsd.org"), isWellFormedEmail: (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) }));
vi.mock("@/lib/auth/session", () => ({ mintSessionCookie: loginState.mintSessionCookie, verifySessionCookie: loginState.verifySession, sessionCookieOptions: { httpOnly: true }, SESSION_COOKIE: "asb_session" }));
vi.mock("@/lib/auth/password", () => ({ hashPassword: vi.fn(), verifyPassword: loginState.verifyPassword, DUMMY_HASH: "dummy-hash", safeEqual: (a: string, b: string) => a === b }));
vi.mock("@/lib/auth/redirect", () => ({ resolveRedirect: () => "/admin" }));
vi.mock("@/lib/auth/throttle", () => ({ beginLoginThrottle: loginState.beginThrottle, resetLoginThrottlePair: loginState.resetThrottle, resolveTrustedClientAddress: loginState.address, distributedThrottleEnabled: () => process.env.AUTH_THROTTLE_ENABLED === "true", THROTTLED_MESSAGE: "Too many attempts. Try again in 15 minutes." }));
import { lookupRoster, register, signIn, signOut } from "../actions";
function form(email: string, password: string) { const data = new FormData(); data.set("email", email); data.set("password", password); data.set("next", ""); return data; }
beforeEach(() => { delete process.env.AUTH_THROTTLE_ENABLED; vi.clearAllMocks(); loginState.verifyPassword.mockResolvedValue(true); });
describe("roster lookup at sign-up (#162)", () => {
  beforeEach(() => { loginState.deriveRole.mockReturnValue("student"); });
  it("returns only the short name and grade on a hit", async () => {
    loginState.rosterIdentity.mockResolvedValue({ fullName: "Maya Torres", shortName: "Maya T.", gradeLevel: 10 });
    await expect(lookupRoster("Maya@students.esuhsd.org", "12345678")).resolves.toEqual({ shortName: "Maya T.", gradeLevel: 10 });
    expect(loginState.rosterIdentity).toHaveBeenCalledWith({ email: "maya@students.esuhsd.org", studentId: "12345678" });
  });
  it("says what to do on a miss", async () => {
    loginState.rosterIdentity.mockResolvedValue(null);
    await expect(lookupRoster("maya@students.esuhsd.org", "12345678")).resolves.toEqual({ error: "We could not find that ID. Check it, or ask your ASB advisor." });
  });
  it("does not look up a malformed ID", async () => {
    await expect(lookupRoster("maya@students.esuhsd.org", "123")).resolves.toEqual({ error: "Student ID must be 8 digits." });
    expect(loginState.rosterIdentity).not.toHaveBeenCalled();
  });
});
describe("signIn", () => {
  it("rejects malformed email and overlong passwords before account or scrypt work", async () => { await expect(signIn(undefined, form("not-an-email", "password"))).resolves.toEqual({ error: "Incorrect email or password." }); await expect(signIn(undefined, form("staff@esuhsd.org", "x".repeat(129)))).resolves.toEqual({ error: "Incorrect email or password." }); expect(loginState.getAccount).not.toHaveBeenCalled(); expect(loginState.verifyPassword).not.toHaveBeenCalled(); });
  it("mints an active staff account's exact session generation", async () => { loginState.deriveRole.mockReturnValue("staff"); loginState.getAccount.mockResolvedValue({ email: "staff@esuhsd.org", name: "Advisor", passwordHash: "hash", status: "active", sessionGeneration: 7 }); await expect(signIn(undefined, form("staff@esuhsd.org", "password"))).rejects.toThrow("NEXT_REDIRECT:/admin"); expect(loginState.mintSessionCookie).toHaveBeenCalledWith({ email: "staff@esuhsd.org", name: "Advisor", profileComplete: true, sessionGeneration: 7 }); });
  it("keeps an incomplete student's generation while redirecting directly to welcome", async () => { loginState.deriveRole.mockReturnValue("student"); loginState.getAccount.mockResolvedValue({ email: "student@students.esuhsd.org", name: "Student", passwordHash: "hash", status: "active", sessionGeneration: 9 }); loginState.getStudentProfile.mockResolvedValue(null); await expect(signIn(undefined, form("student@students.esuhsd.org", "password"))).rejects.toThrow("NEXT_REDIRECT:/welcome"); });
  it("does not apply the legacy email-only map after distributed reservation", async () => { process.env.AUTH_THROTTLE_ENABLED = "true"; loginState.deriveRole.mockReturnValue("staff"); loginState.getAccount.mockResolvedValue({ email: "staff@esuhsd.org", name: "Advisor", passwordHash: "hash", status: "active", sessionGeneration: 1 }); loginState.verifyPassword.mockResolvedValue(false); for (let i = 0; i < 10; i++) await expect(signIn(undefined, form("staff@esuhsd.org", "password"))).resolves.toEqual({ error: "Incorrect email or password." }); loginState.verifyPassword.mockResolvedValue(true); await expect(signIn(undefined, form("staff@esuhsd.org", "password"))).rejects.toThrow("NEXT_REDIRECT:/admin"); expect(loginState.beginThrottle).toHaveBeenCalledTimes(11); });
});

function staffForm(inviteCode: string) { const data = new FormData(); data.set("name", "New Advisor"); data.set("email", "new@esuhsd.org"); data.set("password", "password123"); data.set("inviteCode", inviteCode); data.set("next", ""); return data; }
describe("register (staff with ADMIN_SETUP_CODE)", () => {
  beforeEach(() => { process.env.ADMIN_SETUP_CODE = "13579"; loginState.deriveRole.mockReturnValue("staff"); loginState.createAccount.mockResolvedValue({ sessionGeneration: 1, name: "New Advisor", email: "new@esuhsd.org" }); });
  it("creates the account and signs the staffer straight into /admin", async () => { await expect(register(undefined, staffForm("13579"))).rejects.toThrow("NEXT_REDIRECT:/admin"); expect(loginState.createAccount).toHaveBeenCalledWith(expect.objectContaining({ email: "new@esuhsd.org", role: "staff" })); expect(loginState.mintSessionCookie).toHaveBeenCalledWith({ email: "new@esuhsd.org", name: "New Advisor", profileComplete: true, sessionGeneration: 1 }); });
  it("rejects a wrong or missing invite code without creating an account", async () => { await expect(register(undefined, staffForm("00000"))).resolves.toEqual({ error: "That invite code isn't right." }); await expect(register(undefined, staffForm(""))).resolves.toEqual({ error: "Staff accounts need the invite code from your ASB advisor." }); expect(loginState.createAccount).not.toHaveBeenCalled(); });
  it("is turned off when ADMIN_SETUP_CODE is unset", async () => { delete process.env.ADMIN_SETUP_CODE; await expect(register(undefined, staffForm("13579"))).resolves.toEqual({ error: "Staff registration is turned off — ask your ASB advisor to set the invite code." }); expect(loginState.createAccount).not.toHaveBeenCalled(); });
});
describe("student sign-in needs a roster row (#245)", () => {
  it("refuses a student account with no roster row and mints no cookie", async () => {
    loginState.deriveRole.mockReturnValue("student"); loginState.hasRosterRow.mockResolvedValueOnce(false);
    loginState.getAccount.mockResolvedValue({ email: "kid@students.esuhsd.org", name: "Kid", passwordHash: "hash", status: "active", sessionGeneration: 1 });
    await expect(signIn(undefined, form("kid@students.esuhsd.org", "password"))).resolves.toEqual({ error: "Your email isn't on the ASB roster yet. Ask an ASB officer to add you." });
    expect(loginState.mintSessionCookie).not.toHaveBeenCalled();
  });
  it("does not ask the roster about staff", async () => {
    loginState.deriveRole.mockReturnValue("staff"); loginState.hasRosterRow.mockResolvedValue(false);
    loginState.getAccount.mockResolvedValue({ email: "s@esuhsd.org", name: "S", passwordHash: "hash", status: "active", sessionGeneration: 1 });
    await expect(signIn(undefined, form("s@esuhsd.org", "password"))).rejects.toThrow("NEXT_REDIRECT");
    expect(loginState.hasRosterRow).not.toHaveBeenCalled();
  });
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

describe("sign-in hygiene (#86)", () => {
  beforeEach(() => { loginState.deriveRole.mockReturnValue("staff"); loginState.createAccount.mockResolvedValue({ sessionGeneration: 1, name: "Account Name", email: "new@esuhsd.org" }); process.env.ADMIN_SETUP_CODE = "13579"; });
  it("audits a failed sign-in", async () => {
    loginState.getAccount.mockResolvedValue(null); loginState.verifyPassword.mockResolvedValue(false);
    await signIn(undefined, form("staff@esuhsd.org", "bad"));
    expect(loginState.emitForSubject).toHaveBeenCalledWith({ category: "auth", name: "signin_failure", outcome: "denied", reason: "invalid_credentials" }, "staff@esuhsd.org");
  });
  it("keys the legacy lockout on email + address", async () => {
    loginState.getAccount.mockResolvedValue({ email: "lock@esuhsd.org", name: "A", passwordHash: "h", status: "active", sessionGeneration: 1 }); loginState.verifyPassword.mockResolvedValue(false);
    loginState.address.mockReturnValue("198.51.100.1");
    for (let i = 0; i < 10; i++) await signIn(undefined, form("lock@esuhsd.org", "bad"));
    await expect(signIn(undefined, form("lock@esuhsd.org", "bad"))).resolves.toEqual({ error: "Too many attempts. Try again in 15 minutes." });
    loginState.address.mockReturnValue("198.51.100.2");
    await expect(signIn(undefined, form("lock@esuhsd.org", "bad"))).resolves.toEqual({ error: "Incorrect email or password." });
  });
  it("signOut bumps the session generation of the signed-in account", async () => {
    loginState.verifySession.mockReturnValue({ email: "staff@esuhsd.org" }); loginState.getCookie.mockReturnValue({ value: "c" });
    await expect(signOut()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(loginState.bump).toHaveBeenCalledWith("staff@esuhsd.org");
  });
  it("says 'already registered' only for a true duplicate", async () => {
    loginState.createAccount.mockRejectedValue(new Error("An account with that email already exists."));
    await expect(register(undefined, staffForm("13579"))).resolves.toEqual({ error: "This email is already registered. Switch to the Sign in tab to sign in." });
    loginState.createAccount.mockRejectedValue(new Error("accounts insert failed: boom"));
    const r = await register(undefined, staffForm("13579"));
    expect(r?.error).not.toMatch(/already registered/);
  });
  it("takes the session display name from the created account", async () => {
    await expect(register(undefined, staffForm("13579"))).rejects.toThrow("NEXT_REDIRECT");
    expect(loginState.mintSessionCookie).toHaveBeenCalledWith(expect.objectContaining({ name: "Account Name" }));
  });
  it("shows a distinct message when the throttle store is down", async () => {
    loginState.beginThrottle.mockResolvedValueOnce({ allowed: false, reason: "store" } as never);
    const r = await signIn(undefined, form("staff@esuhsd.org", "pw"));
    expect(r?.error).toMatch(/temporarily unavailable/);
    expect(r?.error).not.toMatch(/Too many/);
  });
});

describe("school email proof (#102)", () => {
  function studentForm() { const d = new FormData(); d.set("name", "Kid Student"); d.set("email", "kid@students.esuhsd.org"); d.set("password", "password123"); d.set("inviteCode", ""); d.set("next", ""); d.set("studentId", "12345678"); d.set("gradeLevel", "10"); d.set("asbPeriod", "P1"); d.set("officerScope", "none"); d.set("officerRole", ""); return d; }
  it("rejects a student whose email and ID are not on the roster, creating nothing", async () => {
    loginState.deriveRole.mockReturnValue("student"); loginState.matchRoster.mockResolvedValue(false);
    const r = await register(undefined, studentForm());
    expect(r?.error).toMatch(/roster/i);
    expect(loginState.matchRoster).toHaveBeenCalledWith({ email: "kid@students.esuhsd.org", studentId: "12345678" });
    expect(loginState.createAccount).not.toHaveBeenCalled();
  });
  it("does not sign a new pending staff account in", async () => {
    process.env.ADMIN_SETUP_CODE = "13579"; loginState.deriveRole.mockReturnValue("staff");
    loginState.createAccount.mockResolvedValue({ sessionGeneration: 1, name: "New Advisor", email: "new@esuhsd.org", status: "pending" });
    const r = await register(undefined, staffForm("13579"));
    expect(r?.error).toMatch(/approv/i);
    expect(loginState.mintSessionCookie).not.toHaveBeenCalled();
  });
  it("tells a pending staff account it is awaiting approval at sign-in", async () => {
    loginState.deriveRole.mockReturnValue("staff");
    loginState.getAccount.mockResolvedValue({ email: "new@esuhsd.org", name: "N", passwordHash: "h", status: "pending", sessionGeneration: 1 });
    const r = await signIn(undefined, form("new@esuhsd.org", "password"));
    expect(r?.error).toMatch(/approv/i);
    expect(loginState.mintSessionCookie).not.toHaveBeenCalled();
  });
});
