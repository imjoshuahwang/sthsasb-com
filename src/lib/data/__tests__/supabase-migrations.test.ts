import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/0022_repair_event_security_and_student_delete.sql"),
  "utf8",
);
const sql = migration.replace(/^\s*--.*$/gm, "");
const functionBody = sql.match(
  /create or replace function public\.permanently_delete_student\([\s\S]*?\n\$\$;/,
)?.[0];

function normalized(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function deleteStatement(table: string) {
  return functionBody?.match(new RegExp(`delete from public\\.${table}[\\s\\S]*?;`))?.[0];
}

const targetCardPredicate = normalized(`
  where card_id in (select 'att:' || id::text from unnest(v_signup_ids) as ids(id))
     or card_id in (select 'hoursreq:' || id::text from unnest(v_request_ids) as ids(id));
`);

describe("Supabase P0 repair migration", () => {
  it("limits event-plan tables to service-role CRUD behind RLS", () => {
    expect(sql).toContain("revoke all on table public.opportunity_events, public.opportunity_series from public;");
    expect(sql).toContain("revoke all on table public.opportunity_events, public.opportunity_series from anon, authenticated;");
    expect(sql).toContain("grant select, insert, update, delete on table public.opportunity_events, public.opportunity_series to service_role;");
    expect(sql).toContain("alter table public.opportunity_events enable row level security;");
    expect(sql).toContain("alter table public.opportunity_series enable row level security;");
  });

  it("enforces account-parent integrity for every permanent-delete writer", () => {
    expect(sql).toContain("conrelid = 'public.students'::regclass");
    expect(sql).toContain("foreign key (email) references public.accounts (email) on update cascade on delete cascade not valid;");
    for (const table of ["signups", "hours_requests", "hours_entries", "student_messages"]) {
      expect(sql).toContain(`conrelid = 'public.${table}'::regclass`);
      expect(sql).toContain("foreign key (student_email) references public.accounts (email) on update cascade on delete cascade not valid;");
    }
  });

  it("deletes only the target student's attendance and hours-request triage rows before their source rows", () => {
    expect(functionBody).toBeDefined();
    expect(normalized(functionBody!)).toContain(
      "from public.signups where student_email = v_email;",
    );
    expect(normalized(functionBody!)).toContain(
      "from public.hours_requests where student_email = v_email;",
    );
    expect(normalized(functionBody!)).toContain(
      "perform 1 from public.accounts where email = v_email for update;",
    );

    for (const table of ["triage_history", "triage_decisions", "triage_snoozes"]) {
      expect(normalized(deleteStatement(table)!)).toContain(targetCardPredicate);
    }
    expect(deleteStatement("triage_snoozes")).not.toMatch(/like\s+['"]/i);
    expect(functionBody!.indexOf(deleteStatement("triage_snoozes")!)).toBeLessThan(
      functionBody!.indexOf("delete from public.hours_requests"),
    );
    expect(functionBody!.indexOf(deleteStatement("triage_snoozes")!)).toBeLessThan(
      functionBody!.indexOf("delete from public.signups"),
    );
  });

  it("replaces the deletion RPC without the nonexistent profile table and keeps it service-role-only", () => {
    expect(functionBody).toBeDefined();
    expect(functionBody).not.toContain("student_profiles");
    expect(normalized(functionBody!)).toContain("delete from public.students where email = v_email;");
    expect(functionBody).toContain("security definer");
    expect(functionBody).toContain("set search_path = public");
    expect(sql).toContain("revoke all on function public.permanently_delete_student(text, text) from public;");
    expect(sql).toContain("revoke all on function public.permanently_delete_student(text, text) from anon, authenticated;");
    expect(sql).toContain("grant execute on function public.permanently_delete_student(text, text) to service_role;");
  });
});

describe("0028 staff pending status (#102)", () => {
  const m0026 = readFileSync(resolve(process.cwd(), "supabase/migrations/0028_staff_pending_status.sql"), "utf8").replace(/^\s*--.*$/gm, "");
  it("widens the status check to include pending without dropping data", () => {
    expect(normalized(m0026)).toContain("check (status in ('active', 'deactivated', 'deleted', 'pending'))");
    expect(m0026).not.toMatch(/drop table|delete from|truncate/i);
  });
  it("creates the pre-account roster table with no accounts FK, service_role only", () => {
    const n = normalized(m0026);
    expect(n).toMatch(/create table if not exists public\.roster \( email text primary key, student_id text not null/);
    expect(n).not.toMatch(/references public\.accounts/);
    expect(n).toContain("enable row level security");
    expect(n).toContain("grant select, insert, update, delete on public.roster to service_role");
  });
});

