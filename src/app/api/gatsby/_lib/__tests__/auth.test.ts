import { afterEach, describe, expect, it, vi } from "vitest";
import { requireGatsbyAuth } from "../auth";

afterEach(() => {
  vi.unstubAllEnvs();
});

function request(authorization?: string) {
  return new Request("https://sthsasb.com/api/gatsby/opportunities", {
    headers: authorization ? { authorization } : undefined,
  });
}

describe("Gatsby bridge authorization", () => {
  it("fails closed when the shared secret is not configured", () => {
    vi.stubEnv("GATSBY_SHARED_SECRET", "temporary");
    delete process.env.GATSBY_SHARED_SECRET;

    expect(requireGatsbyAuth(request() as never)?.status).toBe(503);
  });

  it("accepts only an exact Bearer token", () => {
    vi.stubEnv("GATSBY_SHARED_SECRET", "correct-secret");

    expect(requireGatsbyAuth(request("Bearer correct-secret") as never)).toBeNull();
    expect(requireGatsbyAuth(request("Bearer wrong-secret") as never)?.status).toBe(401);
    expect(requireGatsbyAuth(request("Basic correct-secret") as never)?.status).toBe(401);
    expect(requireGatsbyAuth(request("Bearer correct-secret trailing") as never)?.status).toBe(401);
  });
});
