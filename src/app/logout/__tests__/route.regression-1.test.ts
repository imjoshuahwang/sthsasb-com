import { beforeEach, describe, expect, it, vi } from "vitest";

// Regression: ISSUE-001 — local production logout rejected a safe host alias
// Found by /qa on 2026-09-03
// Report: .gstack/qa-reports/qa-report-localhost-2026-09-03.md
const { deleteCookie } = vi.hoisted(() => ({
  deleteCookie: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ delete: deleteCookie })),
}));

import { POST } from "../route";

beforeEach(() => {
  deleteCookie.mockClear();
});

describe("POST /logout host alias regression", () => {
  it("accepts the browser Origin when Next reconstructs the URL with a local hostname alias", async () => {
    const response = await POST(new Request("http://localhost:3420/logout", {
      method: "POST",
      headers: {
        host: "127.0.0.1:3420",
        origin: "http://127.0.0.1:3420",
      },
    }));

    expect(response.status).toBe(303);
    expect(deleteCookie).toHaveBeenCalledWith("asb_session");
  });

  it("still rejects a different Origin even when a Host header is present", async () => {
    const response = await POST(new Request("https://sthsasb.com/logout", {
      method: "POST",
      headers: {
        host: "sthsasb.com",
        origin: "https://attacker.example",
      },
    }));

    expect(response.status).toBe(403);
    expect(deleteCookie).not.toHaveBeenCalled();
  });
});
