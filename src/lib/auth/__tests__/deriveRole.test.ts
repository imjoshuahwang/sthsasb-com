import { afterEach, describe, expect, it, vi } from "vitest";
import { adminEmails, deriveRole, isAdminEmail, sessionUserFor } from "../index";
import { sessionCookieOptions } from "../session";
import { loadAccountStatusRows } from "../../data/supabase";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("admin role fallback", () => {
  it("recognizes Mr. Pham as an administrator", () => {
    vi.stubEnv("ADMIN_EMAILS", "phamma@esuhsd.org,imjoshuahwang@gmail.com");

    expect(isAdminEmail("phamma@esuhsd.org")).toBe(true);
    expect(deriveRole("phamma@esuhsd.org")).toBe("admin");
  });

  it("keeps Mr. Pham as an administrator when production has a stale allowlist", () => {
    vi.stubEnv("ADMIN_EMAILS", "imjoshuahwang@gmail.com");

    expect(isAdminEmail("phamma@esuhsd.org")).toBe(true);
    expect(deriveRole("phamma@esuhsd.org")).toBe("admin");
  });

  it("uses the safe defaults when the configured allowlist is blank", () => {
    vi.stubEnv("ADMIN_EMAILS", "   ");

    expect(adminEmails()).toEqual([
      "phamma@esuhsd.org",
      "imjoshuahwang@gmail.com",
    ]);
  });

  it("normalizes and de-duplicates configured administrators", () => {
    vi.stubEnv(
      "ADMIN_EMAILS",
      " OTHER.ADMIN@example.com, other.admin@example.com ",
    );

    expect(adminEmails()).toEqual([
      "phamma@esuhsd.org",
      "other.admin@example.com",
    ]);
    expect(isAdminEmail(" Other.Admin@example.com ")).toBe(true);
  });
});

describe("role derivation fails closed", () => {
  it("gives a stranger's address no role instead of defaulting to student", () => {
    vi.stubEnv("ADMIN_EMAILS", "phamma@esuhsd.org");

    expect(deriveRole("someone@gmail.com")).toBeNull();
    expect(deriveRole("someone@students.esuhsd.org.evil.com")).toBeNull();
    expect(sessionUserFor({ email: "someone@gmail.com", name: "X" })).toBeNull();
  });

  it("still maps the three known address kinds", () => {
    vi.stubEnv("ADMIN_EMAILS", "phamma@esuhsd.org");

    expect(deriveRole("kid@students.esuhsd.org")).toBe("student");
    expect(deriveRole("teacher@esuhsd.org")).toBe("staff");
    expect(sessionUserFor({ email: "kid@students.esuhsd.org", name: "Kid" })?.role).toBe("student");
  });
});

describe("remembered sessions", () => {
  it("keeps the browser signed in for at least ten days", () => {
    expect(sessionCookieOptions.maxAge).toBeGreaterThanOrEqual(10 * 24 * 60 * 60);
  });
});

describe("account status read", () => {
  it("uses the current account schema without a retry", async () => {
    const selected: string[] = [];
    const fakeClient = {
      from: () => ({
        select: (columns: string) => ({ order: () => ({ range: async () => {
          selected.push(columns);
          return {
            data: [{ email: "student@students.esuhsd.org", status: "deactivated" }],
            error: null,
          };
        } }) }),
      }),
    };

    const rows = await loadAccountStatusRows(fakeClient as never);

    expect(selected).toEqual(["email, status"]);
    expect(rows).toEqual([{ email: "student@students.esuhsd.org", status: "deactivated" }]);
  });

  it("does not hide unrelated account read failures", async () => {
    const fakeClient = {
      from: () => ({
        select: () => ({ order: () => ({ range: async () => ({
          data: null,
          error: { code: "42501", message: "permission denied for table accounts" },
        }) }) }),
      }),
    };

    await expect(loadAccountStatusRows(fakeClient as never)).rejects.toThrow(
      "accounts list failed: permission denied for table accounts",
    );
  });

  it("normalizes an empty account result to an empty list", async () => {
    const fakeClient = {
      from: () => ({
        select: () => ({ order: () => ({ range: async () => ({ data: null, error: null }) }) }),
      }),
    };

    await expect(loadAccountStatusRows(fakeClient as never)).resolves.toEqual([]);
  });

});
