import { beforeEach, describe, expect, it, vi } from "vitest";

const loginState = vi.hoisted(() => ({
  getAccount: vi.fn(),
  getStudentProfile: vi.fn(),
  setCookie: vi.fn(),
  verifyPassword: vi.fn(),
  mintSessionCookie: vi.fn(() => "signed-cookie"),
  deriveRole: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ set: loginState.setCookie, delete: vi.fn() })),
}));
vi.mock("next/navigation", () => ({ redirect: loginState.redirect }));
vi.mock("@/lib/data", () => ({
  db: {
    getAccount: loginState.getAccount,
    getStudentProfile: loginState.getStudentProfile,
  },
}));
vi.mock("@/lib/auth", () => ({
  allowedStudentDomain: () => "students.esuhsd.org",
  deriveRole: loginState.deriveRole,
  isStaffDomainEmail: (email: string) => email.endsWith("@esuhsd.org"),
  isStudentDomainEmail: (email: string) => email.endsWith("@students.esuhsd.org"),
  isWellFormedEmail: (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
}));
vi.mock("@/lib/auth/session", () => ({
  mintSessionCookie: loginState.mintSessionCookie,
  sessionCookieOptions: { httpOnly: true },
  SESSION_COOKIE: "asb_session",
}));
vi.mock("@/lib/auth/password", () => ({
  hashPassword: vi.fn(),
  verifyPassword: loginState.verifyPassword,
  DUMMY_HASH: "dummy-hash",
}));
vi.mock("@/lib/auth/redirect", () => ({ resolveRedirect: () => "/admin" }));

import { signIn } from "../actions";

function form(email: string, password: string) {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  data.set("next", "");
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  loginState.verifyPassword.mockResolvedValue(true);
});

describe("signIn", () => {
  it("rejects malformed email and overlong passwords before account or scrypt work", async () => {
    await expect(signIn(undefined, form("not-an-email", "password"))).resolves.toEqual({
      error: "Incorrect email or password.",
    });
    await expect(signIn(undefined, form("staff@esuhsd.org", "x".repeat(129)))).resolves.toEqual({
      error: "Incorrect email or password.",
    });
    expect(loginState.getAccount).not.toHaveBeenCalled();
    expect(loginState.verifyPassword).not.toHaveBeenCalled();
  });

  it("mints an active staff account's exact session generation", async () => {
    loginState.deriveRole.mockReturnValue("staff");
    loginState.getAccount.mockResolvedValue({
      email: "staff@esuhsd.org", name: "Advisor", passwordHash: "hash",
      status: "active", sessionGeneration: 7,
    });

    await expect(signIn(undefined, form("staff@esuhsd.org", "password"))).rejects.toThrow(
      "NEXT_REDIRECT:/admin",
    );

    expect(loginState.mintSessionCookie).toHaveBeenCalledWith({
      email: "staff@esuhsd.org", name: "Advisor", profileComplete: true, sessionGeneration: 7,
    });
    expect(loginState.setCookie).toHaveBeenCalledWith(
      "asb_session", "signed-cookie", { httpOnly: true },
    );
  });

  it("keeps an incomplete student's generation while redirecting directly to welcome", async () => {
    loginState.deriveRole.mockReturnValue("student");
    loginState.getAccount.mockResolvedValue({
      email: "student@students.esuhsd.org", name: "Student", passwordHash: "hash",
      status: "active", sessionGeneration: 9,
    });
    loginState.getStudentProfile.mockResolvedValue(null);

    await expect(signIn(undefined, form("student@students.esuhsd.org", "password"))).rejects.toThrow(
      "NEXT_REDIRECT:/welcome",
    );
    expect(loginState.mintSessionCookie).toHaveBeenCalledWith(expect.objectContaining({
      profileComplete: false,
      sessionGeneration: 9,
    }));
  });
});
