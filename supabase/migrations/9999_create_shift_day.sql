-- One statement creates the event, its independently editable series, and every shift.
-- A failed insert rolls back the whole function call.
create or replace function public.create_shift_day(
  p_event jsonb, p_template jsonb, p_slots jsonb, p_actor text, p_eligible_grades smallint[] default null
) returns uuid
language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_event_id uuid;
  v_series_id uuid;
  v_slot record;
begin
  perform set_config('gatsby.actor', p_actor, true);
  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) < 1 or jsonb_array_length(p_slots) > 200 then
    raise exception 'Expected 1 to 200 shifts';
  end if;
  if p_eligible_grades is not null and (cardinality(p_eligible_grades) = 0 or not p_eligible_grades <@ '{9,10,11,12}'::smallint[]) then
    raise exception 'Eligible grades must be 9 through 12';
  end if;
  insert into public.opportunity_events
    (name, welcome_message, category, default_location, color, requires_slip, created_by)
  values
    (p_event->>'name', coalesce(p_event->>'welcome_message',''), coalesce(p_event->>'category',''),
     p_event->>'default_location', p_event->>'color', coalesce((p_event->>'requires_slip')::boolean,false), p_actor)
  returning id into v_event_id;

  for v_slot in select * from jsonb_to_recordset(p_slots) as s(
    date text, start_time text, duration_minutes integer, capacity integer, hours_value numeric,
    starts_at timestamptz, ends_at timestamptz
  ) loop
    if v_slot.ends_at <= v_slot.starts_at or v_slot.capacity < 1 or v_slot.duration_minutes < 1 then
      raise exception 'Invalid shift slot';
    end if;
    insert into public.opportunity_series
      (event_id, title, description, location, start_time, duration_minutes,
       capacity, hours_value, bonus_hours, schedule, created_by)
    values
      (v_event_id, p_template->>'title', coalesce(p_template->>'description',''),
       p_template->>'location', v_slot.start_time, v_slot.duration_minutes,
       v_slot.capacity, v_slot.hours_value,
       (p_template->>'bonus_hours')::numeric,
       jsonb_build_object('kind','dates','dates',jsonb_build_array(v_slot.date)), p_actor)
    returning id into v_series_id;

    insert into public.opportunities
      (event_id, series_id, title, description, location, category, starts_at, ends_at,
       capacity, hours_value, bonus_hours, eligible_grades, color, status, created_by)
    values
      (v_event_id, v_series_id, p_template->>'title', coalesce(p_template->>'description',''),
       p_template->>'location', coalesce(p_event->>'category',''), v_slot.starts_at,
       v_slot.ends_at, v_slot.capacity, v_slot.hours_value,
       (p_template->>'bonus_hours')::numeric, p_eligible_grades, p_event->>'color', p_event->>'status', p_actor);
  end loop;

  insert into public.audit_log(actor, action, entity, entity_id, detail)
  values (p_actor, 'event.create', 'event', v_event_id::text,
          'Created shift day for "' || (p_event->>'name') || '"');
  return v_event_id;
end;
$$;

revoke all on function public.create_shift_day(jsonb,jsonb,jsonb,text,smallint[]) from public, anon, authenticated;
grant execute on function public.create_shift_day(jsonb,jsonb,jsonb,text,smallint[]) to service_role;
