-- ASB tables and the weekly LTA grid (#152, epic #139, ADR 0002).
--
-- asb_tables: the named ASB tables. asb_table_members: one table per student
-- (primary key on student_email), FK roster(email) so a roster email change or
-- delete carries through. lta_records: one row = "LTA done" for a table in the
-- week starting that Monday; no row = not run. There is no hours column
-- anywhere: LTAs earn no hours, ever.
--
-- Idempotent and self-contained. Applied by hand; never auto-run.
-- Rollback (manual): drop the six functions, then lta_records,
-- asb_table_members, asb_tables (in that order).

begin;

create table if not exists public.asb_tables (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index if not exists asb_tables_name_lower_key on public.asb_tables (lower(name));

create table if not exists public.asb_table_members (
  student_email text primary key references public.roster(email) on update cascade on delete cascade,
  table_id      uuid not null references public.asb_tables(id) on delete cascade,
  created_at    timestamptz not null default now()
);
create index if not exists asb_table_members_table_idx on public.asb_table_members (table_id);

create table if not exists public.lta_records (
  id         uuid primary key default gen_random_uuid(),
  table_id   uuid not null references public.asb_tables(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  status     text not null default 'done' check (status = 'done'),
  marked_by  text not null,
  marked_at  timestamptz not null default now(),
  unique (table_id, week_start)
);

alter table public.asb_tables enable row level security;
alter table public.asb_table_members enable row level security;
alter table public.lta_records enable row level security;
revoke all on public.asb_tables from public, anon, authenticated;
revoke all on public.asb_table_members from public, anon, authenticated;
revoke all on public.lta_records from public, anon, authenticated;
grant select, insert, update, delete on public.asb_tables to service_role;
grant select, insert, update, delete on public.asb_table_members to service_role;
grant select, insert, update, delete on public.lta_records to service_role;

-- Same row-audit trigger 0038 attaches (0038 skips tables that did not exist yet).
do $$
declare
  t text;
begin
  if to_regprocedure('public.audit_row_change()') is null then
    return;
  end if;
  foreach t in array array['asb_tables', 'asb_table_members', 'lta_records'] loop
    execute format('drop trigger if exists audit_row_change_trg on public.%I', t);
    execute format(
      'create trigger audit_row_change_trg after insert or update or delete on public.%I for each row execute function public.audit_row_change()',
      t);
  end loop;
end
$$;

-- --------------------------------------------------------------------- writers
-- GZ190 = missing actor, GZ191 = no such table, GZ192 = name taken, GZ193 =
-- student already at a table, GZ194 = student not on the roster. A bad name or
-- a non-Monday week is the table CHECK (SQLSTATE 23514).
create or replace function public.create_asb_table(
  p_name text,
  p_actor text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_id uuid;
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);
  if coalesce(trim(p_actor), '') = '' then
    raise exception 'An actor is required.' using errcode = 'GZ190';
  end if;
  -- A name outside 1..40 characters is the table CHECK (23514).
  if exists (select 1 from public.asb_tables where lower(name) = lower(v_name)) then
    raise exception 'A table with that name already exists.' using errcode = 'GZ192';
  end if;
  insert into public.asb_tables (name) values (v_name) returning id into v_id;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'tables.create', 'asb_table', v_id::text, 'Created table ' || v_name);
  return v_id;
end;
$$;

create or replace function public.rename_asb_table(
  p_table_id uuid,
  p_name text,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);
  if coalesce(trim(p_actor), '') = '' then
    raise exception 'An actor is required.' using errcode = 'GZ190';
  end if;
  if not exists (select 1 from public.asb_tables where id = p_table_id) then
    raise exception 'That table doesn''t exist.' using errcode = 'GZ191';
  end if;
  if exists (select 1 from public.asb_tables where lower(name) = lower(v_name) and id <> p_table_id) then
    raise exception 'A table with that name already exists.' using errcode = 'GZ192';
  end if;
  update public.asb_tables set name = v_name where id = p_table_id;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'tables.rename', 'asb_table', p_table_id::text, 'Renamed table to ' || v_name);
end;
$$;

create or replace function public.delete_asb_table(
  p_table_id uuid,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_name text;
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);
  if coalesce(trim(p_actor), '') = '' then
    raise exception 'An actor is required.' using errcode = 'GZ190';
  end if;
  select name into v_name from public.asb_tables where id = p_table_id;
  if not found then
    raise exception 'That table doesn''t exist.' using errcode = 'GZ191';
  end if;
  -- Members and LTA records go with it (ON DELETE CASCADE).
  delete from public.asb_tables where id = p_table_id;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'tables.delete', 'asb_table', p_table_id::text, 'Deleted table ' || v_name);
end;
$$;

create or replace function public.add_asb_table_member(
  p_table_id uuid,
  p_student_email text,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_email text := lower(trim(coalesce(p_student_email, '')));
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);
  if coalesce(trim(p_actor), '') = '' then
    raise exception 'An actor is required.' using errcode = 'GZ190';
  end if;
  if not exists (select 1 from public.asb_tables where id = p_table_id) then
    raise exception 'That table doesn''t exist.' using errcode = 'GZ191';
  end if;
  if not exists (select 1 from public.roster where email = v_email) then
    raise exception 'That student isn''t on the roster.' using errcode = 'GZ194';
  end if;
  -- One table per student.
  if exists (select 1 from public.asb_table_members where student_email = v_email) then
    raise exception 'That student is already at a table.' using errcode = 'GZ193';
  end if;
  insert into public.asb_table_members (table_id, student_email) values (p_table_id, v_email);
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'tables.add_member', 'asb_table', p_table_id::text, 'Added ' || v_email);
end;
$$;

create or replace function public.remove_asb_table_member(
  p_table_id uuid,
  p_student_email text,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_email text := lower(trim(coalesce(p_student_email, '')));
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);
  if coalesce(trim(p_actor), '') = '' then
    raise exception 'An actor is required.' using errcode = 'GZ190';
  end if;
  if not exists (select 1 from public.asb_tables where id = p_table_id) then
    raise exception 'That table doesn''t exist.' using errcode = 'GZ191';
  end if;
  delete from public.asb_table_members where table_id = p_table_id and student_email = v_email;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'tables.remove_member', 'asb_table', p_table_id::text, 'Removed ' || v_email);
end;
$$;

create or replace function public.set_lta_status(
  p_table_id uuid,
  p_week_start date,
  p_done boolean,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);
  if coalesce(trim(p_actor), '') = '' then
    raise exception 'An actor is required.' using errcode = 'GZ190';
  end if;
  if not exists (select 1 from public.asb_tables where id = p_table_id) then
    raise exception 'That table doesn''t exist.' using errcode = 'GZ191';
  end if;
  -- A week that is not a Monday is the table CHECK (23514).
  if p_done then
    insert into public.lta_records (table_id, week_start, status, marked_by)
    values (p_table_id, p_week_start, 'done', p_actor)
    on conflict (table_id, week_start) do nothing;
  else
    delete from public.lta_records where table_id = p_table_id and week_start = p_week_start;
  end if;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'tables.set_lta', 'asb_table', p_table_id::text, (case when p_done then 'Marked LTA done for week ' else 'Cleared LTA for week ' end) || p_week_start::text);
end;
$$;

alter function public.create_asb_table(text, text) owner to postgres;
revoke all on function public.create_asb_table(text, text) from public, anon, authenticated;
grant execute on function public.create_asb_table(text, text) to service_role;
alter function public.rename_asb_table(uuid, text, text) owner to postgres;
revoke all on function public.rename_asb_table(uuid, text, text) from public, anon, authenticated;
grant execute on function public.rename_asb_table(uuid, text, text) to service_role;
alter function public.delete_asb_table(uuid, text) owner to postgres;
revoke all on function public.delete_asb_table(uuid, text) from public, anon, authenticated;
grant execute on function public.delete_asb_table(uuid, text) to service_role;
alter function public.add_asb_table_member(uuid, text, text) owner to postgres;
revoke all on function public.add_asb_table_member(uuid, text, text) from public, anon, authenticated;
grant execute on function public.add_asb_table_member(uuid, text, text) to service_role;
alter function public.remove_asb_table_member(uuid, text, text) owner to postgres;
revoke all on function public.remove_asb_table_member(uuid, text, text) from public, anon, authenticated;
grant execute on function public.remove_asb_table_member(uuid, text, text) to service_role;
alter function public.set_lta_status(uuid, date, boolean, text) owner to postgres;
revoke all on function public.set_lta_status(uuid, date, boolean, text) from public, anon, authenticated;
grant execute on function public.set_lta_status(uuid, date, boolean, text) to service_role;

commit;
