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

  it("leaves local builds unversioned when Vercel metadata is absent", async () => {
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "temporary-test-value");
    delete process.env.VERCEL_GIT_COMMIT_SHA;
    vi.resetModules();

    const { default: config } = await import("../../../../next.config");

    expect(config.deploymentId).toBeUndefined();
  });
});
