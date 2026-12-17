-- Student instructions live on each shift and in a series template.
-- Existing shifts and series have an empty note.
alter table public.opportunities add column details text not null default ''
  constraint opportunities_details_length_check check (char_length(details) <= 500);
alter table public.opportunity_series add column details text not null default ''
  constraint opportunity_series_details_length_check check (char_length(details) <= 500);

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
    insert into public.opportunity_series (event_id,title,description,details,location,start_time,duration_minutes,capacity,hours_value,bonus_hours,schedule,created_by)
    values (p_event_id,p_series->>'title',coalesce(p_series->>'description',''),coalesce(p_series->>'details',''),p_series->>'location',p_series->>'start_time',(p_series->>'duration_minutes')::integer,(p_series->>'capacity')::integer,(p_series->>'hours_value')::numeric,(p_series->>'bonus_hours')::numeric,p_series->'schedule',p_actor)
    returning id into v_target_id;
    if not coalesce((p_series->>'delete_old')::boolean, false) then update public.opportunity_series set schedule = p_series->'old_schedule' where id = p_series_id; end if;
  else
    update public.opportunity_series set title=p_series->>'title', description=coalesce(p_series->>'description',''), details=coalesce(p_series->>'details',''), location=p_series->>'location', start_time=p_series->>'start_time', duration_minutes=(p_series->>'duration_minutes')::integer, capacity=(p_series->>'capacity')::integer, hours_value=(p_series->>'hours_value')::numeric, bonus_hours=(p_series->>'bonus_hours')::numeric, schedule=p_series->'schedule' where id=p_series_id;
  end if;
  update public.opportunities o set title=x.title,description=x.description,details=x.details,location=x.location,capacity=x.capacity,hours_value=x.hours_value,bonus_hours=x.bonus_hours,starts_at=x.starts_at,ends_at=x.ends_at,event_id=p_event_id,series_id=v_target_id,status=x.status,publish_at=x.publish_at,image_url=x.image_url,color=x.color,category=x.category,created_by=p_actor
  from jsonb_to_recordset(p_retained) as x(id uuid,title text,description text,details text,location text,capacity integer,hours_value numeric,bonus_hours numeric,starts_at timestamptz,ends_at timestamptz,status text,publish_at timestamptz,image_url text,color text,category text)
  where o.id=x.id and o.series_id=p_series_id;
  insert into public.opportunities (title,description,details,location,capacity,hours_value,bonus_hours,starts_at,ends_at,event_id,series_id,status,publish_at,image_url,color,category,created_by)
  select x.title,x.description,x.details,x.location,x.capacity,x.hours_value,x.bonus_hours,x.starts_at,x.ends_at,p_event_id,v_target_id,x.status,x.publish_at,x.image_url,x.color,x.category,p_actor
  from jsonb_to_recordset(p_added) as x(title text,description text,details text,location text,capacity integer,hours_value numeric,bonus_hours numeric,starts_at timestamptz,ends_at timestamptz,status text,publish_at timestamptz,image_url text,color text,category text);
  select coalesce(array_agg(l.id) filter (where exists (select 1 from public.signups s where s.opportunity_id=l.id union all select 1 from public.hours_entries h where h.opportunity_id=l.id)), '{}'::uuid[]), coalesce(array_agg(l.id) filter (where not exists (select 1 from public.signups s where s.opportunity_id=l.id union all select 1 from public.hours_entries h where h.opportunity_id=l.id)), '{}'::uuid[]) into v_staffed,v_droppable from (select id from public.opportunities where id=any(v_removed) and series_id=p_series_id for update) l;
  delete from public.opportunities where id=any(v_droppable);
  update public.opportunities set status='closed',series_id=null where id=any(v_staffed);
  if p_scope = 'future' and coalesce((p_series->>'delete_old')::boolean, false) then delete from public.opportunity_series where id=p_series_id; end if;
  insert into public.audit_log(actor,action,entity,entity_id,detail) values (p_actor,'series.update','series',v_target_id,'Atomic series schedule reconciliation');
  return jsonb_build_object('event_id',p_event_id,'series_id',v_target_id,'updated',v_kept_count,'added',v_new_count,'removed',coalesce(array_length(v_droppable,1),0),'closed',coalesce(array_length(v_staffed,1),0));
end; $$;
