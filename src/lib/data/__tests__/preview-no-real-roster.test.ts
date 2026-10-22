import { afterEach, describe, expect, it, vi } from "vitest";
import { FAKE_PEOPLE, SEED_CLUBS } from "../seed/clubs";

// Issue #82: nothing real about minors on the public preview.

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

describe("seed clubs", () => {
  it("use only invented people and example.test emails", () => {
    for (const c of SEED_CLUBS) {
      for (const e of [c.clubEmail, c.submittedBy]) {
        if (e) expect(e).toMatch(/@example\.test$/);
      }
      for (const n of [c.advisor1, c.advisor2, ...c.presidentName.split(", ")]) {
        if (n) expect(FAKE_PEOPLE).toContain(n);
      }
    }
  });

  it("have valid, non-future calendar dates", () => {
    for (const c of SEED_CLUBS) {
      const d = new Date(c.createdAt);
      expect(Number.isNaN(d.getTime())).toBe(false);
      expect(d.toISOString().slice(0, 19) + "Z").toBe(c.createdAt);
      expect(d.getTime()).toBeLessThanOrEqual(Date.parse("2026-10-20T00:00:00Z"));
    }
  });
});

describe("mock importRoster on preview", () => {
  it("rejects when VERCEL_ENV=preview", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const db = await freshMock();
    await expect(db.importRoster("phamma@esuhsd.org")).rejects.toThrow(/preview/i);
  });

  it("passes elsewhere", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    const db = await freshMock();
    const r = await db.importRoster("phamma@esuhsd.org");
    expect(r.studentsImported).toBe(0);
    expect(r.studentsBad).toHaveLength(77);
    expect(new Set(r.studentsBad.map((b) => b.reason))).toEqual(new Set(["Missing student ID"]));
  });
});
