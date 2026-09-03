import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mintSessionCookie, verifySessionCookie } from "../session";

const TEST_SECRET = "test-secret-that-is-longer-than-thirty-two-characters";

function signPayload(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = createHmac("sha256", TEST_SECRET).update(body).digest("base64url");
  return `${body}.${signature}`;
}

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", TEST_SECRET);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("session cookies", () => {
  it("always mints a generation-bound v3 cookie", () => {
    const cookie = mintSessionCookie({
      email: "student@students.esuhsd.org",
      name: "Student",
      profileComplete: false,
      sessionGeneration: 7,
    });

    expect(verifySessionCookie(cookie)).toMatchObject({
      email: "student@students.esuhsd.org",
      profileComplete: false,
      sessionGeneration: 7,
    });
    expect(JSON.parse(Buffer.from(cookie.split(".")[0], "base64url").toString("utf8"))).toMatchObject({
      v: 3,
      sessionGeneration: 7,
    });
  });

  it("refuses to mint an unprotected or invalid generation", () => {
    expect(() => mintSessionCookie({
      email: "student@students.esuhsd.org",
      name: "Student",
      profileComplete: true,
      sessionGeneration: undefined as unknown as number,
    })).toThrow("valid session generation");
    expect(() => mintSessionCookie({
      email: "student@students.esuhsd.org",
      name: "Student",
      profileComplete: true,
      sessionGeneration: 1.5,
    })).toThrow("valid session generation");
  });

  it("rejects non-canonical signatures instead of letting Buffer ignore junk", () => {
    const cookie = mintSessionCookie({
      email: "student@students.esuhsd.org",
      name: "Student",
      profileComplete: true,
      sessionGeneration: 1,
    });

    expect(verifySessionCookie(`${cookie}!`)).toBeNull();
    expect(verifySessionCookie(`${cookie}..`)).toBeNull();
    expect(verifySessionCookie(`${cookie}=`)).toBeNull();
  });

  it("expires at the exact signed expiry second", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-03T12:00:00.000Z"));
    const cookie = mintSessionCookie({
      email: "student@students.esuhsd.org",
      name: "Student",
      profileComplete: true,
      sessionGeneration: 1,
    });
    const payload = JSON.parse(Buffer.from(cookie.split(".")[0], "base64url").toString("utf8"));

    vi.setSystemTime(payload.exp * 1000);
    expect(verifySessionCookie(cookie)).toBeNull();
  });

  it("keeps decoding legacy cookies for a secure account-state check", () => {
    const cookie = signPayload({
      email: "legacy@students.esuhsd.org",
      name: "Legacy Student",
      exp: Math.floor(Date.now() / 1000) + 60,
      v: 2,
      profileComplete: true,
    });

    expect(verifySessionCookie(cookie)).toMatchObject({
      email: "legacy@students.esuhsd.org",
      profileComplete: true,
      sessionGeneration: undefined,
    });
  });
});
