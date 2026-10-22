-- 0038 audit triggers (part of #139, ADR 0002): database-written audit trail.
--
-- * audit_log gains before/after jsonb and a source ('rpc' | 'trigger').
-- * audit_row_change() (generic AFTER INSERT/UPDATE/DELETE row trigger) is
--   attached to every critical table that EXISTS when this runs, so the file
--   is safe before or after sibling migrations 0030-0037. Re-run it after they
--   land to pick up tables that were missing the first time.
-- * audit_log becomes append-only: UPDATE and DELETE raise SQLSTATE GZ020
--   (GZ001-GZ010 are taken by ADR 0002 integrity
--   guards), except DELETE while gatsby.purge = 'on', which only
--   permanently_delete_student() sets (privacy deletion, transaction-local).
-- * Secrets (password_hash, code_hash) are stripped from the snapshots.
--
-- Idempotent: every statement can be re-run. Applied by hand; never auto-run.
--
-- Rollback (manual):
--   drop trigger if exists audit_log_append_only on public.audit_log;
--   drop trigger if exists audit_row_change_trg on public.<each table>;
--   drop function if exists public.audit_row_change();
--   drop function if exists public.guard_audit_log_append_only();
--   grant update, delete, truncate on public.audit_log to service_role;
--   (columns before/after/source are additive; leave or drop them.)
--   permanently_delete_student: re-apply 0022 to restore the previous body.

begin;

alter table public.audit_log add column if not exists before jsonb;
alter table public.audit_log add column if not exists after jsonb;
alter table public.audit_log add column if not exists source text not null default 'rpc';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'audit_log_source_check'
      and conrelid = 'public.audit_log'::regclass
  ) then
    alter table public.audit_log
      add constraint audit_log_source_check check (source in ('rpc','trigger'));
  end if;
end
$$;

-- Generic row audit. Actor comes from the transaction-local setting
-- gatsby.actor (set by the RPC), else 'system'.
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) - array['password_hash','code_hash'] end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) - array['password_hash','code_hash'] end;
  v_row jsonb := coalesce(v_new, v_old);
begin
  insert into public.audit_log (actor, action, entity, entity_id, detail, before, after, source)
  values (
    coalesce(nullif(current_setting('gatsby.actor', true), ''), 'system'),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'email', v_row ->> 'key', v_row ->> 'day', v_row ->> 'student_email', 'unknown'),
    'Row ' || lower(tg_op) || ' on ' || tg_table_name,
    v_old,
    v_new,
    'trigger'
  );
  return null;
end;
$$;

alter function public.audit_row_change() owner to postgres;
revoke all on function public.audit_row_change() from public, anon, authenticated, service_role;

-- Attach to the critical tables that exist right now.
do $$
declare
  t text;
begin
  foreach t in array array[
    'roster', 'signups', 'hours_entries', 'hours_batches', 'hours_requests',
    'opportunities', 'opportunity_events', 'accounts', 'app_settings',
    'school_days', 'asb_tables', 'asb_table_members', 'lta_assignments',
    'permission_slips', 'reset_codes'
  ] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('drop trigger if exists audit_row_change_trg on public.%I', t);
      execute format(
        'create trigger audit_row_change_trg after insert or update or delete on public.%I for each row execute function public.audit_row_change()',
        t);
    end if;
  end loop;
end
$$;

-- student_messages is excluded: its DELETE audit rows (body, student email) would survive privacy purge in audit_log.
do $$
begin
  if to_regclass('public.student_messages') is not null then
    drop trigger if exists audit_row_change_trg on public.student_messages;
  end if;
end
$$;

-- Append-only audit_log. SQLSTATE GZ020 = audit_log is append-only.
create or replace function public.guard_audit_log_append_only()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if tg_op = 'DELETE' and current_setting('gatsby.purge', true) = 'on' then
    return old;
  end if;
  -- UPDATE stays blocked even with purge on (intended).
  raise exception 'audit_log is append-only' using errcode = 'GZ020';
end;
$$;

alter function public.guard_audit_log_append_only() owner to postgres;
revoke all on function public.guard_audit_log_append_only() from public, anon, authenticated, service_role;

drop trigger if exists audit_log_append_only on public.audit_log;
create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row execute function public.guard_audit_log_append_only();

create or replace function public.guard_audit_log_no_truncate()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  raise exception 'audit_log is append-only' using errcode = 'GZ020';
end;
$$;

alter function public.guard_audit_log_no_truncate() owner to postgres;
revoke all on function public.guard_audit_log_no_truncate() from public, anon, authenticated, service_role;

drop trigger if exists audit_log_no_truncate on public.audit_log;
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.guard_audit_log_no_truncate();

revoke update, delete, truncate on public.audit_log from service_role, anon, authenticated;

-- permanently_delete_student: the 0022 body plus (a) a first line,
-- perform set_config('gatsby.purge','on',true), so its audit_log delete passes
-- the guard, (b) search_path = public, pg_catalog (convention), and (c) an
-- audit_log delete that also matches snapshots holding the student's email
-- (cascaded deletes write rows under other entity_ids). Any later migration
-- that replaces this function (e.g. 0030) MUST keep (a) and (c).
-- Conditional: if the live definition already mentions gatsby.purge (e.g. 0030
-- ran first), it is left alone; otherwise it is replaced, so re-running is a
-- no-op after the first run.
do $do$
begin
  if position('gatsby.purge' in pg_get_functiondef('public.permanently_delete_student(text, text)'::regprocedure)) = 0 then
    execute $fn$
create or replace function public.permanently_delete_student(
  p_email text,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_email text := lower(trim(p_email));
  v_signup_ids uuid[];
  v_request_ids uuid[];
  v_hour_ids uuid[];
begin
  perform set_config('gatsby.purge', 'on', true);
  -- Lock the parent before taking child snapshots. New child writes acquire a
  -- foreign-key key-share lock; they either finish before these snapshots or
  -- wait until the account is deleted and then fail their FK check.
  perform 1 from public.accounts where email = v_email for update;
  if not found then
    raise exception 'No account found for that email.';
  end if;

  select coalesce(array_agg(id), '{}'::uuid[]) into v_signup_ids
  from public.signups where student_email = v_email;
  select coalesce(array_agg(id), '{}'::uuid[]) into v_request_ids
  from public.hours_requests where student_email = v_email;
  select coalesce(array_agg(id), '{}'::uuid[]) into v_hour_ids
  from public.hours_entries where student_email = v_email;

  delete from public.triage_history
  where card_id in (select 'att:' || id::text from unnest(v_signup_ids) as ids(id))
     or card_id in (select 'hoursreq:' || id::text from unnest(v_request_ids) as ids(id));
  delete from public.triage_decisions
  where card_id in (select 'att:' || id::text from unnest(v_signup_ids) as ids(id))
     or card_id in (select 'hoursreq:' || id::text from unnest(v_request_ids) as ids(id));
  delete from public.triage_snoozes
  where card_id in (select 'att:' || id::text from unnest(v_signup_ids) as ids(id))
     or card_id in (select 'hoursreq:' || id::text from unnest(v_request_ids) as ids(id));

  delete from public.student_messages where student_email = v_email;
  delete from public.hours_entries where student_email = v_email;
  delete from public.hours_requests where student_email = v_email;
  delete from public.signups where student_email = v_email;
  delete from public.students where email = v_email;
  delete from public.accounts where email = v_email;

  -- This delete runs LAST: audit rows the row triggers wrote during the deletes
  -- above (same transaction, so visible here) carry the email in before/after
  -- and are matched by the email conditions below, so none survive with PII.
  delete from public.audit_log
  where actor = v_email
     or entity_id = v_email
     or entity_id in (select id::text from unnest(v_signup_ids) as ids(id))
     or entity_id in (select id::text from unnest(v_request_ids) as ids(id))
     or entity_id in (select id::text from unnest(v_hour_ids) as ids(id))
     or before->>'student_email' = v_email or after->>'student_email' = v_email
     or before->>'email' = v_email or after->>'email' = v_email;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'student.permanently_deleted', 'student', 'permanently-deleted',
    'A student record was permanently deleted');
end;
$$;
    $fn$;
  end if;
end
$do$;

revoke all on function public.permanently_delete_student(text, text) from public;
revoke all on function public.permanently_delete_student(text, text) from anon, authenticated;
grant execute on function public.permanently_delete_student(text, text) to service_role;

commit;
