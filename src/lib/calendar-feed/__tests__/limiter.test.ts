import { describe, expect, it } from "vitest";
import { feedLimitKey } from "../limiter";

const headers = new Headers({ host: "example.com", "x-vercel-forwarded-for": "8.8.8.8" });

describe("feedLimitKey", () => {
  it("keys on the trusted client address when one resolves", () => {
    const env = { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", AUTH_THROTTLE_VERCEL_HOSTS: "example.com" } as unknown as NodeJS.ProcessEnv;
    expect(feedLimitKey(headers, "tok-a", env)).toBe("ip:8.8.8.8");
    expect(feedLimitKey(headers, "tok-b", env)).toBe("ip:8.8.8.8");
  });

  it("falls back to a per-token key when the address cannot be trusted", () => {
    const env = { NODE_ENV: "production" } as unknown as NodeJS.ProcessEnv;
    const a = feedLimitKey(headers, "tok-a", env);
    expect(a).toMatch(/^token:[0-9a-f]{64}$/);
    expect(a).not.toContain("tok-a");
    expect(feedLimitKey(headers, "tok-a", env)).toBe(a);
    expect(feedLimitKey(headers, "tok-b", env)).not.toBe(a);
  });
});
