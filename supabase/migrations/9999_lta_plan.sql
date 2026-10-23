-- LTA plan card (#174). A plan can exist before an LTA is marked done.
create table public.lta_plans (
  table_id uuid not null references public.asb_tables(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  plan jsonb,
  recap jsonb,
  updated_by text not null,
  updated_at timestamptz not null default now(),
  primary key (table_id, week_start),
  check (plan is null or (jsonb_typeof(plan) = 'object' and length(coalesce(plan->>'activity', '')) between 1 and 80)),
  check (recap is null or (jsonb_typeof(recap) = 'array' and jsonb_array_length(recap) between 1 and 3))
);
alter table public.lta_plans enable row level security;
revoke all on public.lta_plans from public, anon, authenticated;
grant select, insert, update, delete on public.lta_plans to service_role;

create or replace function public.set_lta_plan_card(
  p_table_id uuid, p_week_start date, p_actor text, p_plan jsonb, p_recap jsonb, p_kind text, p_today date
) returns void language plpgsql security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_day date;
begin
  if nullif(trim(p_actor), '') is null then
    raise exception 'An actor is required.' using errcode = 'GZ190';
  end if;
  if not exists (select 1 from public.asb_tables where id = p_table_id) then
    raise exception 'That table doesn''t exist.' using errcode = 'GZ191';
  end if;
  if not exists (select 1 from public.asb_table_members where table_id = p_table_id and student_email = lower(trim(p_actor))) then
    raise exception 'Only a member of that table can do that.' using errcode = 'GZ196';
  end if;
  if not exists (select 1 from public.lta_rota where week_start = p_week_start and table_id = p_table_id) then
    raise exception 'That table has no LTA this week.' using errcode = 'GZ199';
  end if;
  v_day := p_week_start + 1;
  if exists (select 1 from public.lta_skip_dates where day = v_day) then
    v_day := p_week_start + 3;
  end if;
  if exists (select 1 from public.lta_skip_dates where day = v_day) then
    raise exception 'That table has no LTA this week.' using errcode = 'GZ199';
  end if;
  if p_kind = 'plan' then
    if p_today >= v_day then
      raise exception 'The LTA day has arrived, so the plan is closed.' using errcode = 'GZ197';
    end if;
    if p_plan is null or jsonb_typeof(p_plan) <> 'object' or length(coalesce(p_plan->>'activity', '')) not between 1 and 80 then
      raise exception 'Say what the table is doing.' using errcode = '23514';
    end if;
    insert into public.lta_plans (table_id, week_start, plan, updated_by)
    values (p_table_id, p_week_start, p_plan, lower(trim(p_actor)))
    on conflict (table_id, week_start) do update set plan = excluded.plan, updated_by = excluded.updated_by, updated_at = now();
  elsif p_kind = 'recap' then
    if p_today < v_day then
      raise exception 'The recap opens on the LTA day.' using errcode = 'GZ198';
    end if;
    insert into public.lta_plans (table_id, week_start, recap, updated_by)
    values (p_table_id, p_week_start, p_recap, lower(trim(p_actor)))
    on conflict (table_id, week_start) do update set recap = excluded.recap, updated_by = excluded.updated_by, updated_at = now();
  else
    raise exception 'Unknown card edit.' using errcode = '22023';
  end if;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (lower(trim(p_actor)), 'tables.set_' || p_kind, 'lta_plan', p_table_id::text, 'Updated LTA ' || p_kind || ' for week ' || p_week_start::text);
end;
$$;
revoke all on function public.set_lta_plan_card(uuid, date, text, jsonb, jsonb, text, date) from public, anon, authenticated;
grant execute on function public.set_lta_plan_card(uuid, date, text, jsonb, jsonb, text, date) to service_role;
