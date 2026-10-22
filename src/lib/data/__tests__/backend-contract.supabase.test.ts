import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { supabaseDb } from "../supabase";
import { client } from "../supabase/client";
import { describeBackendContract } from "./contract/backend-contract";
import { assertLocalSupabaseUrl } from "./contract/local-supabase-guard";

// Opt-in: only `npm run test:contract-db` sets SUPABASE_CONTRACT_DB=1 and
// points the env at a throwaway local Supabase. Plain `npm test` skips it.
const enabled = process.env.SUPABASE_CONTRACT_DB === "1";

if (enabled) {
  // Throws at collection time (before any query) if the URL is not loopback.
  assertLocalSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  describeBackendContract("supabase (local)", () => supabaseDb);

  // Catalog checks need SQL the DataAPI cannot express, so they go through psql
  // against the same throwaway DB (CONTRACT_DB_URL, set by run-contract-db-test.mjs).
  describe("roster identity catalog", () => {
    const psql = (sql: string) => {
      const url = process.env.CONTRACT_DB_URL;
      if (!url) throw new Error("CONTRACT_DB_URL is not set; run via npm run test:contract-db");
      assertLocalSupabaseUrl(`http://${new URL(url).host}`);
      const r = spawnSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-At", "-F", "|", "-c", sql], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`psql failed: ${r.stderr}`);
      return r.stdout.trim().split("\n").filter(Boolean);
    };
    // Every public column holding a student's email: student_email anywhere, plus students.email.
    const studentEmailColumns = `
      select c.table_name, c.column_name
      from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
      where c.table_schema = 'public'
        and (c.column_name = 'student_email' or (c.table_name = 'students' and c.column_name = 'email'))`;
    const referencesRoster = `
      exists (select 1 from pg_constraint k
              where k.contype = 'f' and k.confrelid = 'public.roster'::regclass
                and k.conrelid = format('public.%I', c.table_name)::regclass
                and k.conkey = array[(select a.attnum from pg_attribute a where a.attrelid = k.conrelid and a.attname = c.column_name)])`;

    it("every student-email column has a foreign key to roster", () => {
      const all = psql(`select c.table_name || '.' || c.column_name from (${studentEmailColumns}) c order by 1`);
      expect(all).toEqual(expect.arrayContaining([
        "students.email", "signups.student_email", "hours_entries.student_email",
        "hours_requests.student_email", "student_messages.student_email",
      ]));
      const missing = psql(`select c.table_name || '.' || c.column_name from (${studentEmailColumns}) c where not ${referencesRoster} order by 1`);
      expect(missing).toEqual([]);
    });

    it("permanentlyDeleteStudent leaves no row in any table that references the roster", async () => {
      const e = `purge${Date.now().toString(36)}@example.test`;
      await supabaseDb.createAccount({ email: e, name: "Pat Purge", passwordHash: "h", role: "student" });
      await supabaseDb.adjustHours({ studentEmail: e, hours: 2, actor: "admin" });
      await supabaseDb.sendStudentMessage({ studentEmail: e, body: "hi", author: "admin" });
      const cols = psql(`select c.table_name || '|' || c.column_name from (${studentEmailColumns}) c where ${referencesRoster}`)
        .map((l) => l.split("|") as [string, string]);
      const count = () => cols.map(([t, col]) => Number(psql(`select count(*) from public.${t} where ${col} = '${e}'`)[0]));
      expect(count().some((n) => n > 0)).toBe(true);
      await supabaseDb.permanentlyDeleteStudent({ email: e, actor: "admin" });
      expect(count().every((n) => n === 0)).toBe(true);
      expect(psql(`select count(*) from public.roster where email = '${e}'`)).toEqual(["0"]);
    });
  });

  // DB-level: the foreign keys themselves refuse deleting a shift with history,
  // even for a caller that bypasses the delete_* RPCs (0034, ADR 0002).
  describe("0034 foreign keys (local)", () => {
    it("deleting a shift that has a signup fails with a foreign key violation", async () => {
      const start = Date.now() + 48 * 3600_000;
      const o = await supabaseDb.createOpportunity({
        title: `FK ${start}`, description: "d", location: "Gym", category: "",
        startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3600_000).toISOString(),
        capacity: 2, hoursValue: 1, color: "#336699", status: "open", createdBy: "contract@example.test",
      });
      const email = `fk${start}@example.test`;
      await supabaseDb.createAccount({ email, name: "Fk", passwordHash: "h", role: "student" });
      await supabaseDb.signUp({ opportunityId: o.id, studentEmail: email, studentName: "Fk" });
      const { error } = await client().from("opportunities").delete().eq("id", o.id);
      expect(error?.code).toBe("23503");
      expect(await supabaseDb.getOpportunity(o.id)).not.toBeNull();
    });
  });
} else {
  describe.skip("DataAPI contract: supabase (local)", () => {
    it("runs only via npm run test:contract-db", () => {});
  });
}

describe("local supabase guard", () => {
  it("accepts loopback URLs", () => {
    expect(assertLocalSupabaseUrl("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
    expect(assertLocalSupabaseUrl("http://localhost:54321")).toBe("http://localhost:54321");
  });
  it("throws for non-local or missing URLs", () => {
    for (const bad of ["https://abc.supabase.co", "http://127.0.0.1.evil.com", "http://evil.com/localhost", "", undefined]) {
      expect(() => assertLocalSupabaseUrl(bad)).toThrow(/non-local/);
    }
  });
});
