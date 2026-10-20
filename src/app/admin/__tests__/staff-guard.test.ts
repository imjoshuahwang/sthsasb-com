import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ getSession: vi.fn(), calls: [] as string[] }));
vi.mock("@/lib/auth", () => ({ getSession: state.getSession }));
vi.mock("@/lib/auth/password", () => ({
  verifyPassword: vi.fn(), hashPassword: vi.fn(), DUMMY_HASH: "dummy",
}));
vi.mock("@/lib/auth/throttle", () => ({ clearLoginThrottleForSupport: vi.fn() }));
vi.mock("@/lib/data", () => ({
  db: new Proxy({}, {
    get: (_t, name) => vi.fn(async () => { state.calls.push(String(name)); return undefined; }),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/data/admin-cache", () => ({
  revalidateAdminRoster: vi.fn(), revalidateAdminTriage: vi.fn(),
  revalidateAdminAudit: vi.fn(), revalidateAdminReads: vi.fn(),
}));
vi.mock("@/lib/data/public-cache", () => ({
  revalidatePublicAnnouncements: vi.fn(), revalidatePublicOpportunities: vi.fn(),
  revalidatePublicLeaderboard: vi.fn(), revalidatePublicClubs: vi.fn(), revalidatePublicBoards: vi.fn(),
}));

import * as general from "../actions";
import * as signups from "../signups/actions";
import * as hours from "../hours/actions";
import * as students from "../students/actions";

// Add new admin action modules here; every exported function is covered.
const MODULES: Record<string, Record<string, unknown>> = { general, signups, hours, students };

const ACTIONS = Object.entries(MODULES).flatMap(([mod, ns]) =>
  Object.entries(ns).filter(([, v]) => typeof v === "function")
    .map(([name, fn]) => [`${mod}.${name}`, fn as (...a: unknown[]) => Promise<unknown>] as const));

const SESSIONS = {
  "no session": null,
  "student session": { isStaff: false, isAdmin: false, role: "student", email: "s@students.esuhsd.org" },
};

beforeEach(() => { state.calls.length = 0; });

describe("admin actions require staff", () => {
  it("covers a meaningful number of actions", () => {
    expect(ACTIONS.length).toBeGreaterThan(20);
  });
  for (const [label, session] of Object.entries(SESSIONS)) {
    describe(label, () => {
      it.each(ACTIONS)("%s rejects and touches no data", async (_name, fn) => {
        state.getSession.mockResolvedValue(session);
        const dummy = Array.from({ length: 8 }, () => "x");
        const result = await fn(...dummy).catch(() => ({ ok: false }));
        expect((result as { ok?: boolean } | undefined)?.ok).toBe(false);
        expect(state.calls).toEqual([]);
      });
    });
  }
});
