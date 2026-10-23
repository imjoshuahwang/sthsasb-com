import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(resolve(process.cwd(), "supabase/migrations", f), "utf8").replace(/--.*$/gm, "").toLowerCase();
const sql = read("0055_add_walkin_atomic.sql");

describe("0055 add_walkin_atomic migration (#151)", () => {
  it("is a pinned security definer", () => {
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = public, pg_catalog");
  });

  it("locks the opportunity row before it counts seats", () => {
    expect(read("0032_signup_rpcs.sql")).toMatch(/gz_lock_and_gate[\s\S]*?from public\.opportunities where id = p_opportunity_id for update/);
    const lock = sql.indexOf("gz_lock_and_gate(p_opportunity_id");
    const count = sql.indexOf("confirmed_count >= ");
    const insert = sql.indexOf("signup_atomic(");
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(count);
    expect(count).toBeLessThan(insert);
  });

  it("refuses a full event with GZ025 (GZ022-24 belong to shift reflections)", () => {
    expect(sql).toContain("errcode = 'gz025'");
    expect(sql).not.toContain("gz022");
  });

  it("is service_role only", () => {
    expect(sql).toContain("revoke all on function public.add_walkin_atomic(uuid, text, text) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.add_walkin_atomic(uuid, text, text) to service_role");
    expect(sql).not.toMatch(/grant [^;]* to (anon|authenticated|public)/);
  });
});
