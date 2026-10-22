import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildSchoolDaySeed, schoolDaySeedValuesSql, SEED_SETTINGS } from "../core/school-calendar-seed";
import { DEFAULT_HOURS_GOAL, hoursGoalOf, MAX_DAY_NOTE, validateSchoolDayInput, validateSetting } from "../core/school-calendar";

describe("hoursGoalOf (#144)", () => {
  it("reads the stored goal and defaults to 25", () => {
    expect(DEFAULT_HOURS_GOAL).toBe(25);
    expect(hoursGoalOf({})).toBe(25);
    expect(hoursGoalOf({ hours_goal: 30 })).toBe(30);
    expect(hoursGoalOf({ hours_goal: "30" })).toBe(25);
    expect(hoursGoalOf({ hours_goal: 0 })).toBe(25);
  });
});

const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0035_settings_calendar.sql"), "utf8");
const seed = buildSchoolDaySeed();
const byDay = new Map(seed.map((d) => [d.day, d]));

describe("school calendar seed", () => {
  it("has 180 instructional days between Aug 6 2026 and Jun 3 2027", () => {
    expect(seed[0].day).toBe("2026-08-06");
    expect(seed.at(-1)?.day).toBe("2027-06-03");
    expect(seed.filter((d) => d.dayType !== "no_school")).toHaveLength(180);
  });

  it("matches the official exceptions", () => {
    expect(byDay.get("2026-09-07")?.dayType).toBe("no_school");
    expect(byDay.get("2026-09-08")?.dayType).toBe("odd");
    for (const d of ["2027-06-01", "2027-06-02", "2027-06-03"]) expect(byDay.get(d)?.dayType).toBe("minimum");
    expect(byDay.get("2026-08-10")?.dayType).toBe("regular"); // a plain Monday
    expect(byDay.get("2026-08-11")?.dayType).toBe("odd");
    expect(byDay.get("2026-08-12")?.dayType).toBe("regular"); // rally exception overrides Wednesday
    expect(byDay.has("2026-08-08")).toBe(false); // weekend
  });

  it("keeps every note within the column limit", () => {
    for (const d of seed) expect((d.note ?? "").length).toBeLessThanOrEqual(MAX_DAY_NOTE);
  });

  it("migration 0035 carries exactly the rows the TS module produces", () => {
    const block = sql.match(/-- BEGIN GENERATED school_days seed\n([\s\S]*?)\n-- END GENERATED/)?.[1];
    expect(block).toBe(schoolDaySeedValuesSql());
    expect(sql).toContain(`('school_year', '"${SEED_SETTINGS.school_year}"'::jsonb, 'seed')`);
    expect(sql).toContain(`('hours_goal', '${SEED_SETTINGS.hours_goal}'::jsonb, 'seed')`);
  });
});

describe("migration 0035 shape", () => {
  const code = sql.replace(/^\s*--.*$/gm, "");
  it("is service-role only behind RLS, with idempotent seeds", () => {
    for (const t of ["app_settings", "school_days"]) {
      expect(code).toContain(`alter table public.${t} enable row level security;`);
      expect(code).toContain(`revoke all on public.${t} from public, anon, authenticated;`);
      expect(code).toContain(`grant select, insert, update, delete on public.${t} to service_role;`);
    }
    expect(code).toContain("on conflict (key) do nothing;");
    expect(code).toContain("on conflict (day) do nothing;");
  });
  it("writers are security definer, pinned, and service-role only", () => {
    expect(code.match(/security definer\nset search_path = public, pg_catalog\nset statement_timeout = '3s'/g)).toHaveLength(2);
    expect(code).toContain("revoke all on function public.set_school_day(date, text, text, text) from public, anon, authenticated;");
    expect(code).toContain("grant execute on function public.set_app_setting(text, jsonb, text) to service_role;");
    expect(code).not.toMatch(/permission_slips|slip_kinds/);
  });
});

describe("shared validation mirrors the CHECKs", () => {
  it("rejects a bad day type, date or note", () => {
    expect(() => validateSchoolDayInput("2026-10-01", "bogus", null)).toThrow();
    expect(() => validateSchoolDayInput("2026-13-01", "odd", null)).toThrow();
    expect(() => validateSchoolDayInput("2026-10-01", "odd", "x".repeat(MAX_DAY_NOTE + 1))).toThrow();
    expect(() => validateSchoolDayInput("2026-10-01", "odd", "ok")).not.toThrow();
  });
  it("rejects bad setting values", () => {
    for (const v of [0, 501, "25", null]) expect(() => validateSetting("hours_goal", v)).toThrow();
    expect(() => validateSetting("hours_goal", 25)).not.toThrow();
    expect(() => validateSetting("school_year", "2026-2027")).toThrow();
    expect(() => validateSetting("bell_times", [])).toThrow();
    expect(() => validateSetting("nope", 1)).toThrow();
  });
});
