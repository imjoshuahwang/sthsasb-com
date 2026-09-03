import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("deployment identity", () => {
  it("uses the Vercel commit SHA to identify a production deployment", async () => {
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "test-deployment-sha");
    vi.resetModules();

    const { default: config } = await import("../../../../next.config");

    expect(config.deploymentId).toBe("test-deployment-sha");
  });

  it("truncates a real (40-char) commit SHA to Next's 32-char deploymentId limit", async () => {
    // Vercel's VERCEL_GIT_COMMIT_SHA is always a full 40-char SHA. A 20-char
    // fixture (see the test above) never exercises the limit and let a
    // production-breaking build error ship on 2026-09-02.
    const fullSha = "e16e092f3f1e429e165f6ff8e880607ee81ca3f5";
    expect(fullSha).toHaveLength(40);
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", fullSha);
    vi.resetModules();

    const { default: config } = await import("../../../../next.config");

    expect(config.deploymentId).toBe(fullSha.slice(0, 32));
    expect(config.deploymentId!.length).toBeLessThanOrEqual(32);
  });

  it("leaves local builds unversioned when Vercel metadata is absent", async () => {
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "temporary-test-value");
    delete process.env.VERCEL_GIT_COMMIT_SHA;
    vi.resetModules();

    const { default: config } = await import("../../../../next.config");

    expect(config.deploymentId).toBeUndefined();
  });
});
