import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TABLE_ERRORS } from "../core/tables";

const raw = readFileSync(resolve(process.cwd(), "supabase/migrations/0044_tables_lta.sql"), "utf8");
const code = raw.replace(/^\s*--.*$/gm, "");
const RPCS = [
  ["create_asb_table", "text, text"],
  ["rename_asb_table", "uuid, text, text"],
  ["delete_asb_table", "uuid, text"],
  ["add_asb_table_member", "uuid, text, text"],
  ["remove_asb_table_member", "uuid, text, text"],
  ["set_lta_status", "uuid, date, boolean, text"],
] as const;

describe("migration 0044 shape", () => {
  it("is service-role only behind RLS, with the roster FK and the Monday CHECK", () => {
    for (const t of ["asb_tables", "asb_table_members", "lta_records"]) {
      expect(code).toContain(`alter table public.${t} enable row level security;`);
      expect(code).toContain(`revoke all on public.${t} from public, anon, authenticated;`);
      expect(code).toContain(`grant select, insert, update, delete on public.${t} to service_role;`);
    }
    expect(code).toContain("references public.roster(email) on update cascade on delete cascade");
    expect(code).toContain("check (extract(isodow from week_start) = 1)");
    expect(code).toContain("unique (table_id, week_start)");
    expect(code).toContain("student_email text primary key");
  });

  it("has no hours column anywhere", () => {
    expect(code).not.toMatch(/\bhours\b/);
  });

  it("attaches the 0038 audit trigger to the three new tables", () => {
    expect(code).toContain("array['asb_tables', 'asb_table_members', 'lta_records']");
    expect(code).toContain("execute function public.audit_row_change()");
  });

  it("six writers are security definer, pinned, audited and service-role only", () => {
    expect(code.match(/security definer\nset search_path = public, pg_catalog\nset statement_timeout = '3s'/g)).toHaveLength(6);
    expect(code.match(/insert into public\.audit_log/g)).toHaveLength(6);
    for (const [name, sig] of RPCS) {
      expect(code).toContain(`create or replace function public.${name}(`);
      expect(code).toContain(`revoke all on function public.${name}(${sig}) from public, anon, authenticated;`);
      expect(code).toContain(`grant execute on function public.${name}(${sig}) to service_role;`);
    }
  });

  it("raises GZ190-194 with the exact TABLE_ERRORS text", () => {
    for (const [errcode, { message }] of Object.entries(TABLE_ERRORS)) {
      const sql = message.replace(/'/g, "''");
      expect(code).toContain(`raise exception '${sql}' using errcode = '${errcode}'`);
    }
  });
});
