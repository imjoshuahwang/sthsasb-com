import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0024_distributed_login_throttle.sql"), "utf8");
describe("distributed throttle migration contract", () => {
  it("keeps only aggregate HMAC buckets private and service-role-only", () => {
    expect(sql).toContain("create table if not exists private.auth_throttle_buckets");
    expect(sql).toContain("revoke all on table private.auth_throttle_buckets from public, anon, authenticated");
    expect(sql).toContain("grant all on table private.auth_throttle_buckets to service_role");
    expect(sql).toContain("revoke all on function public.begin_login_throttle_attempt");
    expect(sql).not.toMatch(/\b(email|ip_address|password|header)\b/i);
  });
  it("uses deterministic pair then source advisory locks and fixed policy limits", () => {
    expect(sql.indexOf("'pair:'")).toBeLessThan(sql.indexOf("'source:'"));
    expect(sql).toContain("v_pair <= 10 and v_source <= 30");
    expect(sql).toContain("interval '15 minutes'");
    expect(sql).toContain("interval '24 hours'");
  });
});
