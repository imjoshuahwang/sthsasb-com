import { afterEach, describe, expect, it, vi } from "vitest";
import { deriveRole, isAdminEmail } from "../index";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("admin role fallback", () => {
  it("recognizes Mr. Pham as an administrator", () => {
    vi.stubEnv("ADMIN_EMAILS", "phamma@esuhsd.org,imjoshuahwang@gmail.com");

    expect(isAdminEmail("phamma@esuhsd.org")).toBe(true);
    expect(deriveRole("phamma@esuhsd.org")).toBe("admin");
  });
});
