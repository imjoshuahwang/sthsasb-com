import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { assertCanReflect, cleanReflection } from "../core";
import { mockDb } from "../mock";
import { resetMockStore, store } from "../mock/store";

const DAY = 86_400_000;
const ends = "2026-10-01T20:00:00.000Z";
const ok = { state: "active", attended: true, hasLiveCredit: true, endsAt: ends };

describe("shift reflection rules (#208)", () => {
  it("cleans to one plain line and clears on blank", () => {
    expect(cleanReflection(" a\nb\u0000\tc ")).toBe("a b c");
    expect(cleanReflection("  ")).toBeNull();
    expect(cleanReflection("x".repeat(280))).toHaveLength(280);
    expect(() => cleanReflection("x".repeat(281))).toThrow();
    // Postgres char_length counts code points, so 280 emoji (560 UTF-16 units) is allowed.
    expect([...cleanReflection("😀".repeat(280))!]).toHaveLength(280);
    expect(() => cleanReflection("😀".repeat(281))).toThrow();
  });

  it("allows present, live credit, within 7 days of the shift end", () => {
    expect(() => assertCanReflect({ ...ok, now: Date.parse(ends) + 7 * DAY })).not.toThrow();
    expect(() => assertCanReflect({ ...ok, now: Date.parse(ends) + 7 * DAY + 1 })).toThrow(/7 days/);
  });

  it("rejects absent, unmarked, cancelled and voided rows", () => {
    const now = Date.parse(ends) + DAY;
    for (const bad of [{ attended: false }, { attended: null }, { state: "cancelled_self" }, { hasLiveCredit: false }]) {
      expect(() => assertCanReflect({ ...ok, ...bad, now })).toThrow(/attended/);
    }
  });
});

describe("0048 migration", () => {
  it("guards the column and grants the RPC to service_role only", async () => {
    const sql = (await readFile("supabase/migrations/0048_shift_reflection.sql", "utf8")).replace(/--.*$/gm, "").toLowerCase();
    expect(sql).toMatch(/^\s*begin;/);
    expect(sql).toContain("create trigger signups_reflection_guard before insert or update on public.signups");
    expect(sql).toContain("revoke all on function public.set_signup_reflection(uuid, text, text) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.set_signup_reflection(uuid, text, text) to service_role");
  });
});

describe("mock setReflection (#208)", () => {
  it("rejects as not found when the opportunity is gone, instead of passing the window on an empty date", async () => {
    resetMockStore();
    const su = store().signups[0];
    store().opportunities = store().opportunities.filter((o) => o.id !== su.opportunityId);
    await expect(mockDb.setReflection({ signupId: su.id, studentEmail: su.studentEmail, text: "hi" })).rejects.toThrow(/not found/);
  });
});
