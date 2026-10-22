import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyPassword } from "@/lib/auth/password";
import { REQUIRED_ADMIN_EMAILS } from "@/lib/students";
const ADMIN = REQUIRED_ADMIN_EMAILS[0];

// Issue #52: a Vercel preview (VERCEL_ENV=preview, NODE_ENV=production) runs
// the mock as a click-through demo; the production deployment never may.

async function freshMock() {
  delete (globalThis as { __asbStore?: unknown }).__asbStore;
  vi.resetModules();
  return (await import("../mock")).mockDb;
}

afterEach(() => {
  vi.unstubAllEnvs();
  delete (globalThis as { __asbStore?: unknown }).__asbStore;
  vi.resetModules();
});

describe("preview mock backend", () => {
  it("boots on a Vercel preview and refuses Vercel production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATA_BACKEND", "mock");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.resetModules();
    const preview = (await import("../index")).db;
    expect(typeof preview.getAccount).toBe("function");

    vi.stubEnv("VERCEL_ENV", "production");
    vi.resetModules();
    await expect(import("../index")).rejects.toThrow(/refused on the Vercel production/);
  });

  it("seeds the advisor as admin with MOCK_STAFF_PASSWORD and the demo student", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MOCK_STAFF_PASSWORD", "preview-staff-pass");
    vi.stubEnv("MOCK_STUDENT_PASSWORD", "preview-student-pass");
    const db = await freshMock();
    const admin = await db.getAccount(ADMIN);
    expect(admin?.role).toBe("admin");
    expect(await verifyPassword("preview-staff-pass", admin!.passwordHash)).toBe(true);
    expect(await verifyPassword("asb-dev", admin!.passwordHash)).toBe(false);
    const student = await db.getAccount("atran12@students.esuhsd.org");
    expect(student?.role).toBe("student");
    expect(await verifyPassword("preview-student-pass", student!.passwordHash)).toBe(true);
  });

  it("seeds no staff logins on a deployment without MOCK_STAFF_PASSWORD", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MOCK_STAFF_PASSWORD", "");
    vi.stubEnv("MOCK_STUDENT_PASSWORD", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = await freshMock();
    expect(await db.getAccount(ADMIN)).toBeNull();
    const student = await db.getAccount("atran12@students.esuhsd.org");
    expect(await verifyPassword("asb-demo-student", student!.passwordHash)).toBe(true);
  });
});
