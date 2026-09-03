import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const proxyState = vi.hoisted(() => ({
  verifySessionCookie: vi.fn(),
  deriveRole: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  SESSION_COOKIE: "asb_session",
  verifySessionCookie: proxyState.verifySessionCookie,
}));
vi.mock("@/lib/auth", () => ({ deriveRole: proxyState.deriveRole }));

import proxy from "../proxy";

function request(path = "/me?from=bookmark") {
  return new NextRequest(`https://sthsasb.com${path}`, {
    headers: { cookie: "asb_session=test" },
  });
}

function identity(overrides: Record<string, unknown> = {}) {
  return {
    email: "student@students.esuhsd.org",
    name: "Student",
    profileComplete: false,
    sessionGeneration: 4,
    ...overrides,
  };
}

beforeEach(() => {
  proxyState.verifySessionCookie.mockReset();
  proxyState.deriveRole.mockReset().mockReturnValue("student");
});

describe("profile-completion proxy", () => {
  it("passes through missing and legacy identities for the secure session read to reject", () => {
    proxyState.verifySessionCookie.mockReturnValueOnce(null).mockReturnValueOnce(
      identity({ sessionGeneration: undefined }),
    );

    expect(proxy(request()).headers.get("x-middleware-next")).toBe("1");
    expect(proxy(request()).headers.get("x-middleware-next")).toBe("1");
  });

  it("redirects an incomplete generation-bound student and strips the original query", () => {
    proxyState.verifySessionCookie.mockReturnValue(identity());

    const response = proxy(request());

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://sthsasb.com/welcome");
  });

  it("passes through complete students and every non-student role", () => {
    proxyState.verifySessionCookie
      .mockReturnValueOnce(identity({ profileComplete: true }))
      .mockReturnValueOnce(identity({ email: "advisor@esuhsd.org" }));
    proxyState.deriveRole.mockReturnValueOnce("student").mockReturnValueOnce("staff");

    expect(proxy(request()).headers.get("x-middleware-next")).toBe("1");
    expect(proxy(request()).headers.get("x-middleware-next")).toBe("1");
  });
});
