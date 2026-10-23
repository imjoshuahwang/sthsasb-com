import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0056_integrity_select_only.sql"), "utf8").replace(/--.*$/gm, "").toLowerCase();

const TABLES = ["signups", "hours_entries", "hours_batches", "roster", "reset_codes"];
const WRITES = "insert, update, delete, truncate, references, trigger";

describe("0056 integrity lockdown migration (#255)", () => {
  for (const t of TABLES) {
    it(`${t}: service_role is SELECT-only`, () => {
      expect(sql).toContain(`revoke ${WRITES} on table public.${t} from service_role`);
      expect(sql).toContain(`grant select on table public.${t} to service_role`);
    });

    it(`${t}: public, anon and authenticated cannot write`, () => {
      expect(sql).toContain(`revoke ${WRITES} on table public.${t} from public, anon, authenticated`);
    });
  }

  it("grants no write privilege and touches no other table", () => {
    expect(sql).not.toMatch(/grant\s+(all|insert|update|delete|truncate)\b/);
    const touched = [...sql.matchAll(/on table public\.(\w+)/g)].map((m) => m[1]);
    expect(new Set(touched)).toEqual(new Set(TABLES));
  });

  it("leaves opportunities and audit_log alone (#251, #252)", () => {
    expect(sql).not.toContain("opportunities");
    expect(sql).not.toContain("audit_log");
  });

  it("is one transaction", () => {
    expect(sql.trim().startsWith("begin;")).toBe(true);
    expect(sql.trim().endsWith("commit;")).toBe(true);
  });
});
