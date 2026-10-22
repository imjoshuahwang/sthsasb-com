import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const raw = await readFile("supabase/migrations/0038_audit_triggers.sql", "utf8");
const sql = raw.replace(/--.*$/gm, "").toLowerCase();

describe("0038 audit triggers migration", () => {
  it("is one idempotent transaction with a rollback note", () => {
    expect(raw).toMatch(/rollback/i);
    expect(sql).toMatch(/^\s*begin;/);
    expect(sql).toMatch(/commit;\s*$/);
    expect(sql).toContain("add column if not exists before jsonb");
    expect(sql).toContain("add column if not exists after jsonb");
    expect(sql).toContain("add column if not exists source text not null default 'rpc'");
    expect(sql).toMatch(/from pg_constraint[^;]*audit_log_source_check/);
    expect(sql).toContain("source in ('rpc','trigger')");
    expect(sql).toContain("drop trigger if exists");
    expect(sql).not.toMatch(/create\s+function/);
  });

  it("audit_row_change is a pinned security definer owned by postgres with no execute grant", () => {
    const fn = sql.match(/create or replace function public\.audit_row_change\(\)[\s\S]*?\$\$;/)?.[0] ?? "";
    expect(fn).toContain("security definer");
    expect(fn).toContain("set search_path = public, pg_catalog");
    expect(fn).toContain("current_setting('gatsby.actor', true)");
    expect(fn).toContain("'trigger'");
    expect(sql).toContain("alter function public.audit_row_change() owner to postgres");
    expect(sql).toContain("revoke all on function public.audit_row_change() from public, anon, authenticated, service_role");
    expect(sql).not.toMatch(/grant execute on function public\.audit_row_change/);
  });

  it("attaches only to existing critical tables, never to audit_log or throttle tables", () => {
    expect(sql).toContain("to_regclass(");
    expect(sql).toContain("after insert or update or delete");
    for (const t of ["roster", "signups", "hours_entries", "hours_batches", "hours_requests", "opportunities", "opportunity_events", "accounts", "app_settings", "school_days", "asb_tables", "asb_table_members", "lta_assignments", "permission_slips", "reset_codes"]) {
      expect(sql).toContain(`'${t}'`);
    }
    expect(sql).not.toMatch(/'audit_log'\s*,/);
    expect(sql).not.toContain("'student_messages'");
    expect(sql).toMatch(/drop trigger if exists audit_row_change_trg on public\.student_messages/);
    expect(sql).not.toMatch(/'(login_throttle|ops_events)/);
  });

  it("strips secrets from the row snapshots", () => {
    for (const k of ["password_hash", "code_hash"]) expect(sql).toContain(`'${k}'`);
  });

  it("makes audit_log append-only with a purge escape hatch and revoked grants", () => {
    expect(sql).toContain("gz020");
    expect(sql).toContain("before update or delete on public.audit_log");
    expect(sql).toContain("current_setting('gatsby.purge', true) = 'on'");
    expect(sql).toContain("revoke update, delete, truncate on public.audit_log from service_role, anon, authenticated");
  });

  it("blocks TRUNCATE on audit_log", () => {
    expect(sql).toContain("before truncate on public.audit_log");
    expect(sql).toContain("for each statement");
  });

  it("only patches permanently_delete_student when it does not already set gatsby.purge", () => {
    expect(sql).toMatch(/if position\('gatsby\.purge' in pg_get_functiondef\('public\.permanently_delete_student\(text, text\)'::regprocedure\)\) = 0 then/);
    expect(sql).not.toContain("position(v_email");
    expect(sql).toMatch(/\$fn\$[\s\S]*perform set_config\('gatsby\.purge', 'on', true\)[\s\S]*\$fn\$/);
  });

  it("permanently_delete_student sets the purge flag so it can still delete audit rows", () => {
    expect(sql).toContain("set_config('gatsby.purge', 'on', true)");
    expect(sql).toContain("grant execute on function public.permanently_delete_student(text, text) to service_role");
  });

  it("permanently_delete_student uses the conventional search_path", () => {
    const fn = sql.match(/\$fn\$[\s\S]*?\$fn\$/)?.[0] ?? "";
    expect(fn).toContain("set search_path = public, pg_catalog");
    expect(fn).not.toMatch(/set search_path = public\s*\n/);
  });

  it("purge deletes audit snapshots that hold the student email, after the other deletes", () => {
    const fn = sql.match(/\$fn\$[\s\S]*?\$fn\$/)?.[0] ?? "";
    for (const k of ["before", "after"]) {
      for (const c of ["student_email", "email"]) {
        expect(fn).toContain(`${k}->>'${c}' = v_email`);
      }
    }
    expect(fn.indexOf("delete from public.audit_log")).toBeGreaterThan(fn.indexOf("delete from public.accounts where email = v_email"));
  });
});
