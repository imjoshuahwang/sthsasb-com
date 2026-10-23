-- Practice crews (#179). Idempotent; applied by hand; NEVER apply to production without Josh.
-- Needs 0017 (opportunity_events/series), 0028 (roster), 0038 (audit triggers).
-- A crew is a class year or a club; its practices are ordinary series/shifts under the crew's event.
-- Check-in reuses signups + attendance, so there is no new hours path.
-- Rollback (manual, in order): drop functions create_crew(text,text,integer,text,text,text),
--   add_crew_members(uuid,text[],text), remove_crew_members(uuid,text[],text), create_crew_practice(uuid,text,jsonb,jsonb);
--   drop tables crew_practices, crew_members, crews.
begin;

create table if not exists public.crews (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('class', 'club')),
  class_year  integer check (class_year between 2000 and 2100),
  club_name   text,
  name        text not null check (btrim(name) <> ''),
  event_id    uuid not null references public.opportunity_events (id) on delete restrict,
  created_by  text not null,
  created_at  timestamptz not null default now(),
  archived_at timestamptz,
  check ((kind = 'class' and class_year is not null and club_name is null)
      or (kind = 'club' and club_name is not null and btrim(club_name) <> '' and class_year is null))
);

create table if not exists public.crew_members (
  crew_id       uuid not null references public.crews (id) on delete cascade,
  student_email text not null references public.roster (email) on update cascade on delete restrict,
  added_by      text not null,
  added_at      timestamptz not null default now(),
  primary key (crew_id, student_email)
);
create index if not exists crew_members_student_idx on public.crew_members (student_email);

create table if not exists public.crew_practices (
  id         uuid primary key default gen_random_uuid(),
  crew_id    uuid not null references public.crews (id) on delete cascade,
  series_id  uuid not null unique references public.opportunity_series (id) on delete restrict,
  created_by text not null,
  created_at timestamptz not null default now()
);
create index if not exists crew_practices_crew_idx on public.crew_practices (crew_id);

alter table public.crews enable row level security;
alter table public.crew_members enable row level security;
alter table public.crew_practices enable row level security;
revoke all on public.crews from public, anon, authenticated;
revoke all on public.crew_members from public, anon, authenticated;
revoke all on public.crew_practices from public, anon, authenticated;
grant select, insert, update, delete on public.crews to service_role;
grant select, insert, update, delete on public.crew_members to service_role;
grant select, insert, update, delete on public.crew_practices to service_role;

-- Creates the crew and its event together. Returns the crew id.
create or replace function public.create_crew(
  p_actor text, p_kind text, p_class_year integer, p_club_name text, p_name text, p_location text
) returns uuid
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_event uuid; v_crew uuid;
begin
  perform set_config('gatsby.actor', p_actor, true);
  insert into public.opportunity_events (name, default_location, created_by)
    values (btrim(p_name), coalesce(p_location, ''), p_actor) returning id into v_event;
  insert into public.crews (kind, class_year, club_name, name, event_id, created_by)
    values (p_kind, p_class_year, nullif(btrim(p_club_name), ''), btrim(p_name), v_event, p_actor) returning id into v_crew;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'crew.create', 'crew', v_crew::text, 'Created crew "' || btrim(p_name) || '"');
  return v_crew;
end; $$;

-- Adds roster students to a crew; re-adding is a no-op. Returns how many were new.
create or replace function public.add_crew_members(p_crew_id uuid, p_emails text[], p_actor text)
returns integer
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_emails text[]; v_bad text[]; v_added integer;
begin
  perform set_config('gatsby.actor', p_actor, true);
  perform 1 from public.crews where id = p_crew_id for update;
  if not found then raise exception 'That crew does not exist.' using errcode = 'GZ030'; end if;
  select coalesce(array_agg(distinct lower(btrim(e))), '{}') into v_emails from unnest(p_emails) e where btrim(e) <> '';
  if coalesce(array_length(v_emails, 1), 0) = 0 then raise exception 'Select at least one student.' using errcode = '22023'; end if;
  select coalesce(array_agg(e), '{}') into v_bad from unnest(v_emails) e
    where not exists (select 1 from public.roster r where r.email = e);
  if array_length(v_bad, 1) > 0 then
    raise exception 'Some students are not on the roster.' using errcode = 'GZ009', detail = array_to_string(v_bad, ',');
  end if;
  insert into public.crew_members (crew_id, student_email, added_by)
    select p_crew_id, e, p_actor from unnest(v_emails) e on conflict do nothing;
  get diagnostics v_added = row_count;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'crew.members_add', 'crew', p_crew_id::text, 'Added ' || v_added || ' of ' || array_length(v_emails, 1) || ' students');
  return v_added;
end; $$;

-- Removes students from a crew; non-members are ignored. Returns how many were removed.
create or replace function public.remove_crew_members(p_crew_id uuid, p_emails text[], p_actor text)
returns integer
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_removed integer;
begin
  perform set_config('gatsby.actor', p_actor, true);
  perform 1 from public.crews where id = p_crew_id for update;
  if not found then raise exception 'That crew does not exist.' using errcode = 'GZ030'; end if;
  delete from public.crew_members
    where crew_id = p_crew_id and student_email in (select lower(btrim(e)) from unnest(p_emails) e);
  get diagnostics v_removed = row_count;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'crew.members_remove', 'crew', p_crew_id::text, 'Removed ' || v_removed || ' students');
  return v_removed;
end; $$;

-- One practice = a series under the crew's event plus its shifts (p_added, same shape as
-- apply_series_schedule_reconciliation). The spot is the series location.
create or replace function public.create_crew_practice(p_crew_id uuid, p_actor text, p_series jsonb, p_added jsonb)
returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_event uuid; v_series uuid; v_n integer := coalesce(jsonb_array_length(p_added), 0);
begin
  perform set_config('gatsby.actor', p_actor, true);
  select event_id into v_event from public.crews where id = p_crew_id for update;
  if not found then raise exception 'That crew does not exist.' using errcode = 'GZ030'; end if;
  insert into public.opportunity_series (event_id,title,description,location,start_time,duration_minutes,capacity,hours_value,bonus_hours,schedule,created_by)
    values (v_event,p_series->>'title',coalesce(p_series->>'description',''),p_series->>'location',p_series->>'start_time',(p_series->>'duration_minutes')::integer,(p_series->>'capacity')::integer,(p_series->>'hours_value')::numeric,(p_series->>'bonus_hours')::numeric,p_series->'schedule',p_actor)
    returning id into v_series;
  insert into public.opportunities (title,description,location,capacity,hours_value,bonus_hours,starts_at,ends_at,event_id,series_id,status,publish_at,image_url,color,category,created_by)
    select x.title,x.description,x.location,x.capacity,x.hours_value,x.bonus_hours,x.starts_at,x.ends_at,v_event,v_series,x.status,x.publish_at,x.image_url,x.color,x.category,p_actor
    from jsonb_to_recordset(p_added) as x(title text,description text,location text,capacity integer,hours_value numeric,bonus_hours numeric,starts_at timestamptz,ends_at timestamptz,status text,publish_at timestamptz,image_url text,color text,category text);
  insert into public.crew_practices (crew_id, series_id, created_by) values (p_crew_id, v_series, p_actor);
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'crew.practice_create', 'crew', p_crew_id::text, 'Scheduled ' || v_n || ' practices');
  return jsonb_build_object('crew_id', p_crew_id, 'event_id', v_event, 'series_id', v_series, 'added', v_n);
end; $$;

revoke all on function public.create_crew(text, text, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.create_crew(text, text, integer, text, text, text) to service_role;
revoke all on function public.add_crew_members(uuid, text[], text) from public, anon, authenticated;
grant execute on function public.add_crew_members(uuid, text[], text) to service_role;
revoke all on function public.remove_crew_members(uuid, text[], text) from public, anon, authenticated;
grant execute on function public.remove_crew_members(uuid, text[], text) to service_role;
revoke all on function public.create_crew_practice(uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_crew_practice(uuid, text, jsonb, jsonb) to service_role;

commit;
