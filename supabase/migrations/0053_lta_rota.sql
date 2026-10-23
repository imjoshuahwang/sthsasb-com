-- LTA rota (#173, epic #139). Builds on 0044 tables.
--
-- lta_rota: which table runs LTA in the school week starting that Monday; the
-- primary key on week_start means one table per week. lta_skip_dates: weekdays
-- the advisor marks (minimum days, breaks) where no LTA runs. No hours column:
-- LTAs earn no hours. Slots are generated in app code from these two tables.
--
-- Idempotent and self-contained. Applied by hand; never auto-run.
-- Rollback (manual): drop the three functions, then lta_skip_dates, lta_rota.

begin;

create table if not exists public.lta_rota (
  week_start date primary key check (extract(isodow from week_start) = 1),
  table_id   uuid not null references public.asb_tables(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists lta_rota_table_idx on public.lta_rota (table_id);

create table if not exists public.lta_skip_dates (
  day       date primary key check (extract(isodow from day) between 1 and 5),
  reason    text check (reason is null or char_length(reason) <= 200),
  marked_by text not null,
  marked_at timestamptz not null default now()
);

alter table public.lta_rota enable row level security;
alter table public.lta_skip_dates enable row level security;
revoke all on public.lta_rota from public, anon, authenticated;
revoke all on public.lta_skip_dates from public, anon, authenticated;
grant select, insert, update, delete on public.lta_rota to service_role;
grant select, insert, update, delete on public.lta_skip_dates to service_role;

do $$
declare
  t text;
begin
  if to_regprocedure('public.audit_row_change()') is null then
    return;
  end if;
  foreach t in array array['lta_rota', 'lta_skip_dates'] loop
    execute format('drop trigger if exists audit_row_change_trg on public.%I', t);
    execute format(
      'create trigger audit_row_change_trg after insert or update or delete on public.%I for each row execute function public.audit_row_change()',
      t);
  end loop;
end
$$;

-- GZ190 = missing actor, GZ191 = no such table, GZ195 = swap needs two
-- different tables. A non-Monday week or a weekend skip day is the table CHECK (23514).
create or replace function public.set_lta_rota(
  p_week_start date,
  p_table_id uuid,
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
  if p_table_id is null then
    delete from public.lta_rota where week_start = p_week_start;
  else
    if not exists (select 1 from public.asb_tables where id = p_table_id) then
      raise exception 'That table doesn''t exist.' using errcode = 'GZ191';
    end if;
    insert into public.lta_rota (week_start, table_id) values (p_week_start, p_table_id)
    on conflict (week_start) do update set table_id = excluded.table_id;
  end if;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'tables.set_rota', 'lta_rota', p_week_start::text, (case when p_table_id is null then 'Cleared rota for week ' else 'Set rota for week ' end) || p_week_start::text);
end;
$$;

create or replace function public.set_lta_skip_date(
  p_day date,
  p_skip boolean,
  p_reason text,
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
  if p_skip then
    insert into public.lta_skip_dates (day, reason, marked_by) values (p_day, p_reason, p_actor)
    on conflict (day) do update set reason = excluded.reason, marked_by = excluded.marked_by, marked_at = now();
  else
    delete from public.lta_skip_dates where day = p_day;
  end if;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'tables.set_skip', 'lta_skip_date', p_day::text, (case when p_skip then 'Skipped LTA day ' else 'Restored LTA day ' end) || p_day::text);
end;
$$;

-- One statement swaps both tables on every rota week >= p_from_week (null = all),
-- so the exchange is atomic and week_start stays unique.
create or replace function public.swap_lta_rota(
  p_table_a uuid,
  p_table_b uuid,
  p_from_week date,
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
  if p_table_a = p_table_b then
    raise exception 'Pick two different tables to swap.' using errcode = 'GZ195';
  end if;
  if not exists (select 1 from public.asb_tables where id = p_table_a)
     or not exists (select 1 from public.asb_tables where id = p_table_b) then
    raise exception 'That table doesn''t exist.' using errcode = 'GZ191';
  end if;
  update public.lta_rota
     set table_id = case when table_id = p_table_a then p_table_b else p_table_a end
   where table_id in (p_table_a, p_table_b)
     and (p_from_week is null or week_start >= p_from_week);
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'tables.swap_rota', 'asb_table', p_table_a::text, 'Swapped rota weeks with table ' || p_table_b::text);
end;
$$;

alter function public.set_lta_rota(date, uuid, text) owner to postgres;
revoke all on function public.set_lta_rota(date, uuid, text) from public, anon, authenticated;
grant execute on function public.set_lta_rota(date, uuid, text) to service_role;
alter function public.set_lta_skip_date(date, boolean, text, text) owner to postgres;
revoke all on function public.set_lta_skip_date(date, boolean, text, text) from public, anon, authenticated;
grant execute on function public.set_lta_skip_date(date, boolean, text, text) to service_role;
alter function public.swap_lta_rota(uuid, uuid, date, text) owner to postgres;
revoke all on function public.swap_lta_rota(uuid, uuid, date, text) from public, anon, authenticated;
grant execute on function public.swap_lta_rota(uuid, uuid, date, text) to service_role;

commit;
