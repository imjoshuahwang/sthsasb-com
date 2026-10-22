import { afterEach, describe, expect, it, vi } from "vitest";
import { beginLoginThrottle, resetLoginThrottlePair, resolveTrustedClientAddress } from "../throttle";
const original = { ...process.env };
afterEach(() => { process.env = { ...original }; vi.restoreAllMocks(); });
const prod = (): NodeJS.ProcessEnv => ({ ...original, NODE_ENV: "production", DATA_BACKEND: "supabase", VERCEL: "1", VERCEL_ENV: "production", AUTH_THROTTLE_VERCEL_HOSTS: "asb.example.org" });
const source = (value?: string) => new Headers({ host: "asb.example.org", ...(value ? { "x-vercel-forwarded-for": value } : {}) });
const rawSource = (value: string) => ({ get: (name: string) => name === "host" ? "asb.example.org" : name === "x-vercel-forwarded-for" ? value : null }) as Headers;
describe("trusted Vercel client address", () => {
  it("accepts only a direct production, allowlisted globally-routable single address", () => {
    expect(resolveTrustedClientAddress(source("8.8.8.8"), prod())).toBe("8.8.8.8");
    expect(resolveTrustedClientAddress(source("2001:4860:4860::8888"), prod())).toBe("2001:4860:4860::8888");
    expect(resolveTrustedClientAddress(source("2606:4700:4700::1111"), prod())).toBe("2606:4700:4700::1111");
    expect(resolveTrustedClientAddress(source("::ffff:8.8.8.8"), prod())).toBe("8.8.8.8");
  });
  it("rejects spoof chains, generic headers, malformed/Unicode and non-global ranges", () => {
    const bad = ["8.8.8.8,1.1.1.1", " 8.8.8.8", "[8.8.8.8]", "8.8.8.8:443", "fe80::1", "::1", "::", "ff02::1", "2001:db8::1", "2001:2::1", "2001:10::1", "100::1", "2002::1", "2001:0::1", "10.0.0.1", "127.0.0.1", "169.254.1.1", "224.0.0.1", "203.0.113.1", "8.8.8.8%eth0", "８.８.８.８"];
    for (const value of bad) expect(resolveTrustedClientAddress(rawSource(value), prod()), value).toBeUndefined();
    expect(resolveTrustedClientAddress(new Headers({ host: "asb.example.org", "x-forwarded-for": "8.8.8.8", "x-real-ip": "8.8.8.8" }), prod())).toBeUndefined();
  });
  it("rejects preview, missing Vercel proof, wrong host, and production mock mode", () => {
    expect(resolveTrustedClientAddress(source("8.8.8.8"), { ...prod(), VERCEL_ENV: "preview" })).toBeUndefined();
    expect(resolveTrustedClientAddress(source("8.8.8.8"), { ...prod(), VERCEL: undefined })).toBeUndefined();
    expect(resolveTrustedClientAddress(new Headers({ host: "other.example.org", "x-vercel-forwarded-for": "8.8.8.8" }), prod())).toBeUndefined();
    expect(resolveTrustedClientAddress(new Headers(), { ...prod(), DATA_BACKEND: "mock" })).toBeUndefined();
    expect(resolveTrustedClientAddress(new Headers(), { ...original, NODE_ENV: "test", DATA_BACKEND: "mock" })).toBe("192.0.2.1");
  });
  it("fails closed for enabled production mock/config/store failures and observes reset failure safely", async () => {
    process.env = { ...prod(), DATA_BACKEND: "mock", AUTH_THROTTLE_ENABLED: "true", AUTH_THROTTLE_HMAC_SECRET: "a".repeat(32), OPS_EVENTS_ENABLED: "true" };
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    expect(await beginLoginThrottle("signin", "synthetic@example.test", source("8.8.8.8"))).toMatchObject({ allowed: false });
    process.env = { ...prod(), AUTH_THROTTLE_ENABLED: "true", AUTH_THROTTLE_HMAC_SECRET: "a".repeat(32), OPS_EVENTS_ENABLED: "true" };
    expect(await beginLoginThrottle("signin", "synthetic@example.test", source("8.8.8.8"))).toMatchObject({ allowed: false, reason: "store" });
    await resetLoginThrottlePair("signin", "synthetic@example.test", source("8.8.8.8"));
    const output = write.mock.calls.map(([line]) => String(line)).join("");
    expect(output).toContain('"throttle_store_error"');
    expect(output).not.toContain("synthetic@example.test");
  });
  it("keeps deterministic non-production mock pair/source scopes separate and resets only pair state", async () => {
    process.env.AUTH_THROTTLE_ENABLED = "true"; process.env.AUTH_THROTTLE_HMAC_SECRET = "x".repeat(32);
    const input = new Headers(); const alpha = "synthetic-alpha@example.test";
    for (let i = 0; i < 10; i++) expect(await beginLoginThrottle("signin", alpha, input)).toEqual({ allowed: true });
    expect(await beginLoginThrottle("signin", alpha, input)).toMatchObject({ allowed: false, reason: "limited" });
    expect(await beginLoginThrottle("register", alpha, input)).toEqual({ allowed: true });
    await resetLoginThrottlePair("signin", alpha, input);
    expect(await beginLoginThrottle("signin", alpha, input)).toEqual({ allowed: true });
  });
  it("does not let successful logins fill the shared source bucket (school NAT, netting proven past the 200 cap)", async () => {
    process.env.AUTH_THROTTLE_ENABLED = "true"; process.env.AUTH_THROTTLE_HMAC_SECRET = "x".repeat(32);
    const input = new Headers();
    for (let i = 0; i < 250; i++) {
      const email = `nat-student-${i}@example.test`;
      expect(await beginLoginThrottle("signin", email, input)).toEqual({ allowed: true });
      await resetLoginThrottlePair("signin", email, input);
    }
    for (let i = 0; i < 10; i++) expect(await beginLoginThrottle("signin", "nat-fail@example.test", input)).toEqual({ allowed: true });
    expect(await beginLoginThrottle("signin", "nat-fail@example.test", input)).toMatchObject({ allowed: false, reason: "limited" });
  });
});
