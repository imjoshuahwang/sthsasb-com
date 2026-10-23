import { z } from "zod";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ getSession: vi.fn(), calls: [] as string[] }));
vi.mock("@/lib/auth", () => ({
  getSession: (...a: unknown[]) => { state.calls.push("getSession"); return state.getSession(...a); },
}));
vi.mock("@/lib/auth/password", () => ({
  verifyPassword: vi.fn(), hashPassword: vi.fn(), DUMMY_HASH: "dummy",
}));
vi.mock("@/lib/auth/throttle", () => ({ clearLoginThrottleForSupport: vi.fn() }));
vi.mock("@/lib/data", () => ({
  db: new Proxy({}, {
    get: (_t, name) => vi.fn(async () => { state.calls.push(`db.${String(name)}`); return undefined; }),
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

import * as opportunities from "../opportunities/actions";
import * as triage from "../triage/actions";
import * as calendar from "../calendar/actions";
import * as announcements from "../announcements-actions";
import * as grade from "../students/grade-actions";
import * as signups from "../signups/actions";
import * as hours from "../hours/actions";
import * as students from "../students/actions";
import * as tables from "../tables/actions";
import * as cancellation from "../cancellation-actions";
import { markCancellationsSeen } from "../actions";

// Add new admin action modules here; every exported function is covered.
const MODULES: Record<string, Record<string, unknown>> = {
  opportunities, triage, calendar, announcements, grade, signups, hours, students, tables, cancellation,
};

const ACTIONS = Object.entries(MODULES).flatMap(([mod, ns]) =>
  Object.entries(ns).filter(([, v]) => typeof v === "function")
    .map(([name, fn]) => [`${mod}.${name}`, fn as (...a: unknown[]) => Promise<unknown>] as const));

const SESSIONS = {
  "no session": null,
  "student session": { isStaff: false, isAdmin: false, role: "student", email: "s@students.esuhsd.org" },
};

beforeEach(() => { state.calls.length = 0; });

/** The action must consult the session first and never reach the db. Guard
 *  error text is masked by publicActionError, so we check behaviour instead:
 *  junk args that fail validation before the guard would never call getSession. */
async function assertGuarded(fn: (...a: unknown[]) => Promise<unknown>) {
  let result: { ok?: boolean } | undefined;
  try {
    result = (await fn(...Array.from({ length: 8 }, () => "x"))) as typeof result;
  } catch { /* a rejection is fine only if the checks below hold */ }
  if (state.calls[0] !== "getSession") throw new Error("action did not check the session first");
  if (state.calls.some((c) => c.startsWith("db."))) throw new Error("action touched the db");
  if (result !== undefined && result.ok !== false) throw new Error("action did not reject");
}

describe("admin actions require staff", () => {
  it("flags an unguarded action", async () => {
    const unguarded = async (x: unknown) => { z.string().email().parse(x); };
    await expect(assertGuarded(unguarded)).rejects.toThrow("session first");
  });
  it("covers a meaningful number of actions", () => {
    // Exact on purpose: update when adding or removing admin actions.
    expect(ACTIONS.length).toBe(43);
  });
  it("rejects a non-staff cancellation cursor through the admin actions export", async () => {
    state.getSession.mockResolvedValue(SESSIONS["student session"]);
    await expect(markCancellationsSeen("2026-10-22T17:00:00.000Z")).rejects.toThrow("Not signed in as ASB staff.");
    expect(state.calls).toEqual(["getSession"]);
  });
  for (const [label, session] of Object.entries(SESSIONS)) {
    describe(label, () => {
      it.each(ACTIONS)("%s rejects and touches no data", async (_name, fn) => {
        state.getSession.mockResolvedValue(session);
        await assertGuarded(fn);
      });
    });
  }
});
