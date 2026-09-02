import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { config as proxyConfig } from "../../../proxy";
import { SignOutButton } from "@/components/student/sign-out-button";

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

describe("POST /logout", () => {
  it("deletes the session and forces a fresh login document", async () => {
    const response = await POST(new Request("https://sthsasb.com/logout", {
      method: "POST",
      headers: { origin: "https://sthsasb.com" },
    }));

    expect(deleteCookie).toHaveBeenCalledWith("asb_session");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://sthsasb.com/login");
    expect(response.headers.get("clear-site-data")).toBe('"cache"');
  });

  it("rejects a cross-origin logout request", async () => {
    const response = await POST(new Request("https://sthsasb.com/logout", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    }));

    expect(response.status).toBe(403);
    expect(deleteCookie).not.toHaveBeenCalled();
  });

  it("accepts a non-browser request when Origin is absent", async () => {
    const response = await POST(new Request("https://sthsasb.com/logout", {
      method: "POST",
    }));

    expect(response.status).toBe(303);
    expect(deleteCookie).toHaveBeenCalledWith("asb_session");
  });

  it("bypasses the incomplete-student profile proxy", () => {
    expect(unstable_doesMiddlewareMatch({
      config: proxyConfig,
      nextConfig: {},
      url: "/logout",
    })).toBe(false);
  });

  it("renders a normal POST form instead of a client-side logout transition", () => {
    const html = renderToStaticMarkup(createElement(SignOutButton));

    expect(html).toContain('<form action="/logout" method="post">');
    expect(html).toContain('type="submit"');
    expect(html).toContain("Sign out");
  });
});
