-- 0034: delete guards (#147, epic #139, ADR 0002). Idempotent; safe before or after 0029-0039.
-- History is never deleted: a shift that ever had a signup or hours entry can only be
-- archived. The foreign keys enforce it; delete_* RPCs give the friendly GZ010 refusal.

-- 1. Foreign keys: RESTRICT instead of CASCADE / SET NULL ---------------------------
do $$
declare r record; v_con oid;
begin
  for r in select * from (values
    ('signups','opportunity_id','opportunities','signups_opportunity_id_fkey'),
    ('hours_entries','signup_id','signups','hours_entries_signup_id_fkey'),
    ('hours_entries','opportunity_id','opportunities','hours_entries_opportunity_id_fkey')
  ) as t(tbl,col,ref,cname) loop
    select c.oid into v_con from pg_constraint c
      where c.contype = 'f' and c.conrelid = format('public.%I', r.tbl)::regclass
        and c.confrelid = format('public.%I', r.ref)::regclass
        and c.conkey = array[(select attnum from pg_attribute where attrelid = c.conrelid and attname = r.col)]
        and c.confdeltype = 'r' and c.convalidated;
    if v_con is null then
      for v_con in select c.oid from pg_constraint c
        where c.contype = 'f' and c.conrelid = format('public.%I', r.tbl)::regclass
          and c.confrelid = format('public.%I', r.ref)::regclass
          and c.conkey = array[(select attnum from pg_attribute where attrelid = c.conrelid and attname = r.col)]
      loop
        execute format('alter table public.%I drop constraint %I', r.tbl, (select conname from pg_constraint where oid = v_con));
      end loop;
      execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I (id) on delete restrict not valid', r.tbl, r.cname, r.col, r.ref);
      execute format('alter table public.%I validate constraint %I', r.tbl, r.cname);
    end if;
  end loop;
end $$;

-- 2. Archive flag + board index -----------------------------------------------------
alter table public.opportunity_events add column if not exists archived_at timestamptz;
alter table public.opportunities add column if not exists archived_at timestamptz;
create index if not exists opportunities_board_idx
  on public.opportunities (status, starts_at) where archived_at is null;

-- 3. Series reconciliation: close, never delete, a shift that ever had a signup or hours.
-- Copy of the 0023 function; only the staffed/droppable classification changed.
create or replace function public.apply_series_schedule_reconciliation(
  p_series_id uuid, p_pivot_id uuid, p_scope text, p_event_id uuid, p_actor text,
  p_series jsonb, p_retained jsonb, p_added jsonb, p_removed uuid[]
) returns jsonb
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_series public.opportunity_series%rowtype;
  v_pivot public.opportunities%rowtype;
  v_target_id uuid := p_series_id;
  v_removed uuid[] := coalesce(p_removed, '{}'::uuid[]);
  v_staffed uuid[];
  v_droppable uuid[];
  v_new_count integer := coalesce(jsonb_array_length(p_added), 0);
  v_kept_count integer := coalesce(jsonb_array_length(p_retained), 0);
begin
  if p_scope not in ('future', 'series') then raise exception 'invalid reconciliation scope'; end if;
  select * into v_series from public.opportunity_series where id = p_series_id for update;
  if not found then raise exception 'series not found'; end if;
  select * into v_pivot from public.opportunities where id = p_pivot_id for update;
  if not found then raise exception 'opportunity not found'; end if;
  if v_series.event_id <> p_event_id or v_pivot.event_id <> p_event_id or v_pivot.series_id <> p_series_id then
    raise exception 'That shift does not belong to this event.';
  end if;
  -- Lock every current member before classification; a concurrent signup or edit
  -- therefore observes either the whole old schedule or the whole new schedule.
  perform 1 from public.opportunities where series_id = p_series_id for update;
  if p_scope = 'future' then
    insert into public.opportunity_series (event_id,title,description,location,start_time,duration_minutes,capacity,hours_value,bonus_hours,schedule,created_by)
    values (p_event_id,p_series->>'title',coalesce(p_series->>'description',''),p_series->>'location',p_series->>'start_time',(p_series->>'duration_minutes')::integer,(p_series->>'capacity')::integer,(p_series->>'hours_value')::numeric,(p_series->>'bonus_hours')::numeric,p_series->'schedule',p_actor)
    returning id into v_target_id;
    if not coalesce((p_series->>'delete_old')::boolean, false) then update public.opportunity_series set schedule = p_series->'old_schedule' where id = p_series_id; end if;
  else
    update public.opportunity_series set title=p_series->>'title', description=coalesce(p_series->>'description',''), location=p_series->>'location', start_time=p_series->>'start_time', duration_minutes=(p_series->>'duration_minutes')::integer, capacity=(p_series->>'capacity')::integer, hours_value=(p_series->>'hours_value')::numeric, bonus_hours=(p_series->>'bonus_hours')::numeric, schedule=p_series->'schedule' where id=p_series_id;
  end if;
  update public.opportunities o set title=x.title,description=x.description,location=x.location,capacity=x.capacity,hours_value=x.hours_value,bonus_hours=x.bonus_hours,starts_at=x.starts_at,ends_at=x.ends_at,event_id=p_event_id,series_id=v_target_id,status=x.status,publish_at=x.publish_at,image_url=x.image_url,color=x.color,category=x.category,created_by=p_actor
  from jsonb_to_recordset(p_retained) as x(id uuid,title text,description text,location text,capacity integer,hours_value numeric,bonus_hours numeric,starts_at timestamptz,ends_at timestamptz,status text,publish_at timestamptz,image_url text,color text,category text)
  where o.id=x.id and o.series_id=p_series_id;
  insert into public.opportunities (title,description,location,capacity,hours_value,bonus_hours,starts_at,ends_at,event_id,series_id,status,publish_at,image_url,color,category,created_by)
  select x.title,x.description,x.location,x.capacity,x.hours_value,x.bonus_hours,x.starts_at,x.ends_at,p_event_id,v_target_id,x.status,x.publish_at,x.image_url,x.color,x.category,p_actor
  from jsonb_to_recordset(p_added) as x(title text,description text,location text,capacity integer,hours_value numeric,bonus_hours numeric,starts_at timestamptz,ends_at timestamptz,status text,publish_at timestamptz,image_url text,color text,category text);
  select coalesce(array_agg(l.id) filter (where exists (select 1 from public.signups s where s.opportunity_id=l.id union all select 1 from public.hours_entries h where h.opportunity_id=l.id)), '{}'::uuid[]), coalesce(array_agg(l.id) filter (where not exists (select 1 from public.signups s where s.opportunity_id=l.id union all select 1 from public.hours_entries h where h.opportunity_id=l.id)), '{}'::uuid[]) into v_staffed,v_droppable from (select id from public.opportunities where id=any(v_removed) and series_id=p_series_id for update) l;
  delete from public.opportunities where id=any(v_droppable);
  update public.opportunities set status='closed',series_id=null where id=any(v_staffed);
  if p_scope = 'future' and coalesce((p_series->>'delete_old')::boolean, false) then delete from public.opportunity_series where id=p_series_id; end if;
  insert into public.audit_log(actor,action,entity,entity_id,detail) values (p_actor,'series.update','series',v_target_id,'Atomic series schedule reconciliation');
  return jsonb_build_object('event_id',p_event_id,'series_id',v_target_id,'updated',v_kept_count,'added',v_new_count,'removed',coalesce(array_length(v_droppable,1),0),'closed',coalesce(array_length(v_staffed,1),0));
end; $$;

revoke all on function public.apply_series_schedule_reconciliation(uuid,uuid,text,uuid,text,jsonb,jsonb,jsonb,uuid[]) from public, anon, authenticated;
grant execute on function public.apply_series_schedule_reconciliation(uuid,uuid,text,uuid,text,jsonb,jsonb,jsonb,uuid[]) to service_role;

-- 4. delete_* / archive_* RPCs ----------------------------------------------------------
-- Lock order: opportunity -> signups (id asc) -> hours. Attended signup or any hours row
-- refuses with GZ010 and counts; otherwise the unattended signups go, then the shift.
create or replace function public.delete_opportunity(p_id uuid, p_actor text)
returns void language plpgsql security definer
set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_title text; v_n integer; v_h numeric;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select title into v_title from public.opportunities where id = p_id for update;
  if not found then return; end if;
  perform 1 from public.signups where opportunity_id = p_id order by id for update;
  perform 1 from public.hours_entries where opportunity_id = p_id order by id for update;
  select count(*) filter (where attended is true) into v_n from public.signups where opportunity_id = p_id;
  select coalesce(sum(hours), 0) into v_h from public.hours_entries where opportunity_id = p_id;
  if v_n > 0 or exists (select 1 from public.hours_entries where opportunity_id = p_id) then
    raise exception 'This has % signups and % h of credit. Archive it instead.', v_n, trim_scale(v_h) using errcode = 'GZ010';
  end if;
  delete from public.signups where opportunity_id = p_id;
  delete from public.opportunities where id = p_id;
  insert into public.audit_log(actor,action,entity,entity_id,detail)
    values (p_actor,'opportunity.delete','opportunity',p_id::text,'Deleted "' || v_title || '"');
end; $$;

create or replace function public.delete_event(p_id uuid, p_actor text)
returns void language plpgsql security definer
set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_name text; v_n integer; v_h numeric; v_shifts integer; v_signups integer;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select name into v_name from public.opportunity_events where id = p_id for update;
  if not found then return; end if;
  perform 1 from public.opportunities where event_id = p_id order by id for update;
  perform 1 from public.signups where opportunity_id in (select id from public.opportunities where event_id = p_id) order by id for update;
  perform 1 from public.hours_entries where opportunity_id in (select id from public.opportunities where event_id = p_id) order by id for update;
  select count(*) filter (where attended is true), count(*) into v_n, v_signups
    from public.signups where opportunity_id in (select id from public.opportunities where event_id = p_id);
  select coalesce(sum(hours), 0) into v_h
    from public.hours_entries where opportunity_id in (select id from public.opportunities where event_id = p_id);
  if v_n > 0 or exists (select 1 from public.hours_entries where opportunity_id in (select id from public.opportunities where event_id = p_id)) then
    raise exception 'This has % signups and % h of credit. Archive it instead.', v_n, trim_scale(v_h) using errcode = 'GZ010';
  end if;
  select count(*) into v_shifts from public.opportunities where event_id = p_id;
  delete from public.signups where opportunity_id in (select id from public.opportunities where event_id = p_id);
  delete from public.opportunity_events where id = p_id;
  insert into public.audit_log(actor,action,entity,entity_id,detail)
    values (p_actor,'event.delete','event',p_id::text,
      'Deleted event "' || v_name || '" and ' || v_shifts || ' shift(s), ' || v_signups || ' signup(s) with it');
end; $$;

create or replace function public.archive_opportunity(p_id uuid, p_actor text)
returns void language plpgsql security definer
set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_title text;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select title into v_title from public.opportunities where id = p_id for update;
  if not found then return; end if;
  update public.opportunities
    set archived_at = coalesce(archived_at, now()), status = case when status = 'open' then 'closed' else status end
    where id = p_id;
  insert into public.audit_log(actor,action,entity,entity_id,detail)
    values (p_actor,'opportunity.archive','opportunity',p_id::text,'Archived "' || v_title || '"');
end; $$;

create or replace function public.archive_event(p_id uuid, p_actor text)
returns void language plpgsql security definer
set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_name text;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select name into v_name from public.opportunity_events where id = p_id for update;
  if not found then return; end if;
  perform 1 from public.opportunities where event_id = p_id order by id for update;
  update public.opportunity_events set archived_at = coalesce(archived_at, now()) where id = p_id;
  update public.opportunities
    set archived_at = coalesce(archived_at, now()), status = case when status = 'open' then 'closed' else status end
    where event_id = p_id;
  insert into public.audit_log(actor,action,entity,entity_id,detail)
    values (p_actor,'event.archive','event',p_id::text,'Archived event "' || v_name || '"');
end; $$;

do $$
declare f text;
begin
  foreach f in array array['delete_opportunity','delete_event','archive_opportunity','archive_event'] loop
    execute format('alter function public.%I(uuid,text) owner to postgres', f);
    execute format('revoke all on function public.%I(uuid,text) from public, anon, authenticated', f);
    execute format('grant execute on function public.%I(uuid,text) to service_role', f);
  end loop;
end $$;
