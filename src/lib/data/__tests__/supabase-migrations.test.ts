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

describe("0029 btree_gist and ledger columns (#158)", () => {
  const raw = readFileSync(resolve(process.cwd(), "supabase/migrations/0029_btree_gist_and_ledger_columns.sql"), "utf8");
  const n = normalized(raw.replace(/^\s*--.*$/gm, ""));
  it("is wrapped in a transaction and states a rollback", () => {
    expect(raw).toMatch(/rollback/i);
    expect(n).toMatch(/^begin;.*commit;$/);
  });
  it("creates the extension and hours_batches idempotently, service_role only", () => {
    expect(n).toContain("create extension if not exists btree_gist");
    expect(n).toContain("create table if not exists public.hours_batches");
    expect(n).toContain("check (kind in ('bulk_adjust', 'attendance_bulk', 'csv_import', 'request_approve'))");
    expect(n).toContain("check ((undone_at is null) = (undone_by is null))");
    expect(n).toContain("alter table public.hours_batches enable row level security");
    expect(n).toContain("revoke all on public.hours_batches from public, anon, authenticated");
  });
  it("adds ledger columns with if not exists and guards constraints in DO blocks", () => {
    for (const c of ["batch_id uuid", "voided_at timestamptz", "voided_by text", "void_reason text", "request_id uuid"]) {
      expect(n).toContain(`add column if not exists ${c}`);
    }
    expect(n).toContain("on delete restrict");
    expect(n.match(/from pg_constraint/g)?.length).toBeGreaterThanOrEqual(4);
    expect(n).toContain("check (hours <> 0) not valid");
    expect(n).not.toMatch(/validate constraint/);
  });
  it("swaps the signup unique index for a voided-aware partial one and adds the others", () => {
    const create = "create unique index if not exists hours_entries_signup_id_live_unique_idx on public.hours_entries (signup_id) where signup_id is not null and voided_at is null";
    const drop = "drop index if exists public.hours_entries_signup_id_unique_idx";
    expect(n).toContain(create);
    expect(n).toContain(drop);
    expect(n.indexOf(create)).toBeLessThan(n.indexOf(drop));
    expect(n).toContain("on public.hours_entries (request_id) where request_id is not null and voided_at is null");
    expect(n).toContain("on public.hours_entries (batch_id) where batch_id is not null");
    expect(n).toContain("on public.hours_entries (student_email) include (hours) where voided_at is null");
  });
});

describe("0030 roster identity (#141)", () => {
  const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0030_roster_identity.sql"), "utf8").replace(/^\s*--.*$/gm, "");
  const n = normalized(sql);
  const cols = ["students_email", "signups_student_email", "hours_entries_student_email", "hours_requests_student_email", "student_messages_student_email"];

  it("repoints every child foreign key to the roster, NOT VALID then VALIDATE", () => {
    expect(n).toContain("references public.roster (email) on update cascade on delete restrict not valid");
    expect(n).toContain("validate constraint %I");
    for (const c of cols) expect(sql).toContain(`'${c}_roster_fkey'`);
  });

  it("drops all five 0022 account foreign keys in the same file", () => {
    for (const c of cols) expect(sql).toContain(`'${c}_account_fkey'`);
    expect(n).toContain("drop constraint if exists %I");
  });

  it("rewrites permanently_delete_student around the roster row", () => {
    expect(n).toContain("create or replace function public.permanently_delete_student(");
    expect(n).toContain("from public.roster where email = v_email for update");
    expect(n).toContain("delete from public.roster where email = v_email;");
    expect(n).toContain("grant execute on function public.permanently_delete_student(text, text) to service_role;");
  });

  it("locks down upsert_roster_batch", () => {
    const fn = n.slice(n.indexOf("create or replace function public.upsert_roster_batch("));
    expect(fn).toContain("security definer");
    expect(fn).toContain("set search_path = public, pg_catalog");
    expect(n).toMatch(/revoke all on function public\.upsert_roster_batch\([^)]*\) from public, anon, authenticated;/);
    expect(n).toMatch(/grant execute on function public\.upsert_roster_batch\([^)]*\) to service_role;/);
  });

  it("does not sweep every public function or table (no global hygiene)", () => {
    expect(n).not.toContain("from pg_proc");
    expect(n).not.toContain("force row level security");
    expect(n).not.toContain("alter function public.display_name");
    expect(n).not.toMatch(/for \w+ in select [^;]*from pg_class/);
  });

  it("sets search_path and grants on every function it creates", () => {
    const created = [...n.matchAll(/create or replace function (public\.\w+)\(/g)].map((m) => m[1]);
    expect(created).toEqual(expect.arrayContaining(["public.upsert_roster_batch", "public.permanently_delete_student"]));
    for (const f of new Set(created)) {
      const body = n.slice(n.indexOf(`create or replace function ${f}(`));
      const head = body.slice(0, body.indexOf("$$"));
      expect(head, f).toContain("set search_path = public, pg_catalog");
      expect(n, f).toMatch(new RegExp(`revoke all on function ${f.replace(".", "\\.")}\\([^)]*\\) from public, anon, authenticated;`));
      expect(n, f).toMatch(new RegExp(`grant execute on function ${f.replace(".", "\\.")}\\([^)]*\\) to service_role;`));
    }
  });

  it("states its apply order relative to 0029 and 0033", () => {
    expect(readFileSync(resolve(process.cwd(), "supabase/migrations/0030_roster_identity.sql"), "utf8")).toContain("Apply after 0029 and before 0033");
  });
});

describe("0052 checkin device (#186)", () => {
  const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0052_checkin_device.sql"), "utf8").replace(/^\s*--.*$/gm, "");
  it("adds the column and a partial unique index per shift", () => {
    expect(sql).toMatch(/add column if not exists checkin_device text/);
    expect(sql).toMatch(/create unique index if not exists signups_checkin_device_uniq\s+on public\.signups \(opportunity_id, checkin_device\) where checkin_device is not null/);
  });
  it("refuses a second student with GZ013 and never touches the staff RPC", () => {
    expect(sql).toMatch(/errcode = 'GZ013'/);
    expect(sql).not.toMatch(/replace function public\.set_attendance_(atomic|bulk)/);
  });
  it("audits the clear and is service_role only", () => {
    expect(sql).toContain("'signup.checkin_device_clear'");
    expect(sql).toMatch(/revoke all on function public\.check_in_atomic\(uuid, text, text\), public\.clear_checkin_device\(uuid, text, text\)\s+from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.check_in_atomic[^;]*to service_role/);
  });
});

describe("9999 clear phone only when bound (#316)", () => {
  it("returns before update and audit when the locked signup has no device", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/9999_clear_unbound_checkin_device.sql"), "utf8").replace(/^\s*--.*$/gm, "");
    expect(sql).toMatch(/select \* into v_sig from public\.signups where id = p_signup_id for update;[\s\S]*?if not found then raise exception[\s\S]*?if v_sig\.checkin_device is null then\s*return;\s*end if;[\s\S]*?update public\.signups set checkin_device = null[\s\S]*?insert into public\.audit_log/);
  });
});
