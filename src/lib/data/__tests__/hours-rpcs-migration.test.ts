import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const raw = await readFile("supabase/migrations/0033_hours_rpcs.sql", "utf8");
const sql = raw.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim().toLowerCase();
const fn = (name: string) => sql.match(new RegExp(`create or replace function public\\.${name}\\(.*?end;? ?\\$\\$;`))?.[0] ?? "";

describe("0033 hours RPCs migration (#158, #167)", () => {
  it("is one transaction with a rollback note and does not recreate permanently_delete_student", () => {
    expect(raw).toMatch(/rollback/i);
    expect(sql).toMatch(/^begin;/);
    expect(sql).toMatch(/commit; ?$/);
    expect(sql).not.toContain("function public.permanently_delete_student");
  });

  it("attaches the ledger guard: void-only updates, purge-only deletes", () => {
    expect(sql).toContain("create trigger hours_entries_ledger_guard before update or delete on public.hours_entries");
    const g = fn("guard_hours_entries_ledger");
    expect(g).toContain("current_setting('gatsby.purge', true) = 'on'");
    expect(g).toContain("'voided_at'");
    expect(g).toContain("gz021");
  });

  it("guard exempts student_email (account renames cascade) but not other columns; leaderboard views skip voided", () => {
    const g = fn("guard_hours_entries_ledger");
    expect(g.match(/- 'student_email'/g)?.length).toBe(2);
    expect(g).not.toContain("- 'hours'");
    expect(sql).toMatch(/create or replace view public\.leaderboard_totals as .*? where h\.voided_at is null group by/);
    expect(sql).not.toContain("pg_temp");
  });

  it("no function deletes from the ledger any more", () => {
    expect(sql).not.toMatch(/delete from public\.hours_entries/);
    expect(fn("resolve_triage_credit_decision")).toContain("update public.hours_entries set voided_at=now()");
    expect(fn("undo_triage_credit_decision")).toContain("update public.hours_entries set voided_at=now()");
  });

  it("un-tick and undo void live rows; no un-predicated signup_id conflict target remains", () => {
    const r = fn("resolve_triage_credit_decision");
    expect(r).toContain("void_reason='attendance unmarked' where signup_id=v_id and voided_at is null");
    const u = fn("undo_triage_credit_decision");
    expect(u).toContain("where id=(h.revert_data->>'awardedhoursentryid')::uuid and signup_id=v_id and voided_at is null");
    expect(u).toContain("where signup_id=v_id and voided_at is null");
    expect(sql).not.toMatch(/on conflict \(signup_id\) where signup_id is not null do nothing/);
    // set_attendance_atomic (0023) only delegates to resolve_triage_credit_decision, so it needs no re-creation.
    expect(sql).not.toContain("set_attendance_atomic");
  });

  it("credit requests insert source request with a unique request_id, in one transaction", () => {
    const f = fn("resolve_triage_credit_decision");
    expect(f).toContain("'request'");
    expect(f).toContain("on conflict (request_id) where request_id is not null and voided_at is null do nothing");
    expect(f).toContain("on conflict (signup_id) where signup_id is not null and voided_at is null do nothing");
    expect(sql).toContain("check (source in ('attendance','admin_manual','gatsby','request'))");
  });

  it("pending cap trigger also fires on update of status", () => {
    expect(sql).toContain("before insert or update of status on public.hours_requests");
  });

  it("leaderboard_students selects from v_student_totals and totals skip voided rows", () => {
    expect(fn("leaderboard_students")).toContain("public.v_student_totals");
    expect(fn("leaderboard_students")).not.toContain("sum(hours)");
    expect(sql).toMatch(/create or replace view public\.v_student_totals as select .* where h\.voided_at is null and h\.created_at <= now\(\)/);
    expect(sql).toContain("on public.hours_entries (student_email) include (hours) where voided_at is null");
    expect(sql).toContain("on public.hours_entries (batch_id) where batch_id is not null");
  });

  it("every RPC follows the conventions", () => {
    for (const name of ["adjust_hours_bulk", "undo_hours_batch", "resolve_triage_credit_decision", "undo_triage_credit_decision"]) {
      const f = fn(name);
      expect(f, name).toContain("security definer");
      expect(f, name).toContain("set search_path = public, pg_catalog");
      expect(f, name).toContain("set statement_timeout = '3s'");
      expect(f, name).toMatch(/begin perform set_config\('gatsby\.actor', ?p_actor, ?true\);/);
    }
    expect(sql).toContain("revoke all on function %s from public, anon, authenticated");
    expect(sql).toContain("grant execute on function %s to service_role");
    expect(fn("adjust_hours_bulk")).toContain("on conflict (id) do nothing");
    expect(fn("undo_hours_batch")).toContain("gz007");
  });
});
