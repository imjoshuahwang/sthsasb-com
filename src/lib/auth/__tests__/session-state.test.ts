import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({
  cookie: "" as string,
  getAccount: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: () => authState.cookie ? { value: authState.cookie } : undefined,
  })),
}));

vi.mock("../../data", () => ({
  db: { getAccount: authState.getAccount },
}));

import { getSession } from "../index";
import { mintSessionCookie } from "../session";

const TEST_SECRET = "test-secret-that-is-longer-than-thirty-two-characters";

function legacyCookie(): string {
  const body = Buffer.from(JSON.stringify({
    email: "student@students.esuhsd.org",
    name: "Student",
    exp: Math.floor(Date.now() / 1000) + 60,
    v: 2,
    profileComplete: true,
  })).toString("base64url");
  return `${body}.${createHmac("sha256", TEST_SECRET).update(body).digest("base64url")}`;
}

function account(overrides: Record<string, unknown> = {}) {
  return {
    email: "student@students.esuhsd.org",
    name: "Student",
    sessionGeneration: 4,
    status: "active",
    ...overrides,
  };
}

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", TEST_SECRET);
  authState.getAccount.mockReset();
  authState.cookie = mintSessionCookie({
    email: "student@students.esuhsd.org",
    name: "Student",
    profileComplete: true,
    sessionGeneration: 4,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("secure session account checks", () => {
  it("rejects legacy cookies that cannot prove password-reset freshness", async () => {
    authState.cookie = legacyCookie();
    authState.getAccount.mockResolvedValue(account());

    await expect(getSession()).resolves.toBeNull();
    expect(authState.getAccount).not.toHaveBeenCalled();
  });

  it("rejects a cookie invalidated by a generation change", async () => {
    authState.getAccount.mockResolvedValue(account({ sessionGeneration: 5 }));

    await expect(getSession()).resolves.toBeNull();
  });

  it("rejects a deactivated account even when its generation still matches", async () => {
    authState.getAccount.mockResolvedValue(account({ status: "deactivated" }));

    await expect(getSession()).resolves.toBeNull();
  });

  it("returns the generation that was checked for a safe cookie refresh", async () => {
    authState.getAccount.mockResolvedValue(account());

    await expect(getSession()).resolves.toMatchObject({
      email: "student@students.esuhsd.org",
      role: "student",
      sessionGeneration: 4,
    });
    expect(authState.getAccount).toHaveBeenCalledTimes(1);
  });
});
