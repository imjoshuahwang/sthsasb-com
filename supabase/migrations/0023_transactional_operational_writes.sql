-- Atomic staff-only operational writes. Every function body runs in the caller's
-- transaction: a late audit failure aborts its earlier schedule/credit changes too.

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
  select coalesce(array_agg(l.id) filter (where exists (select 1 from public.signups s where s.opportunity_id=l.id and s.state='active')), '{}'::uuid[]), coalesce(array_agg(l.id) filter (where not exists (select 1 from public.signups s where s.opportunity_id=l.id and s.state='active')), '{}'::uuid[]) into v_staffed,v_droppable from (select id from public.opportunities where id=any(v_removed) and series_id=p_series_id for update) l;
  delete from public.opportunities where id=any(v_droppable);
  update public.opportunities set status='closed',series_id=null where id=any(v_staffed);
  if p_scope = 'future' and coalesce((p_series->>'delete_old')::boolean, false) then delete from public.opportunity_series where id=p_series_id; end if;
  insert into public.audit_log(actor,action,entity,entity_id,detail) values (p_actor,'series.update','series',v_target_id,'Atomic series schedule reconciliation');
  return jsonb_build_object('event_id',p_event_id,'series_id',v_target_id,'updated',v_kept_count,'added',v_new_count,'removed',coalesce(array_length(v_droppable,1),0),'closed',coalesce(array_length(v_staffed,1),0));
end; $$;

create or replace function public.resolve_triage_credit_decision(p_card_id text,p_decision text,p_actor text,p_session_id text)
returns jsonb language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_id uuid; v_req public.hours_requests%rowtype; v_signup public.signups%rowtype; v_opp public.opportunities%rowtype; v_history uuid; v_entry uuid; v_yes boolean := p_decision='yes'; v_message text;
begin
 if p_decision not in ('yes','no') then raise exception 'invalid triage decision'; end if;
 if p_card_id like 'hoursreq:%' then
   v_id := substring(p_card_id from 10)::uuid; select * into v_req from public.hours_requests where id=v_id for update;
   if not found or v_req.status <> 'pending' then return jsonb_build_object('ok',false,'message','That request is gone.'); end if;
   update public.hours_requests set status=case when v_yes then 'approved' else 'denied' end,resolved_at=now(),resolved_by=p_actor where id=v_id;
   if v_yes then insert into public.hours_entries(student_email,student_name,hours,source,note,created_by) values(v_req.student_email,v_req.student_name,v_req.hours,'admin_manual',v_req.justification,p_actor) returning id into v_entry; end if;
   v_message := case when v_yes then '+'||v_req.hours||'h approved for '||v_req.student_name else 'Denied request from '||v_req.student_name end;
   insert into public.audit_log(actor,action,entity,entity_id,detail) values(p_actor,case when v_yes then 'hours_request.approve' else 'hours_request.deny' end,'hours_request',v_id,v_message);
   insert into public.triage_history(session_id,card_id,kind,decision,summary,actor,revert_data) values(p_session_id,p_card_id,'hours_request',p_decision,v_message,p_actor,jsonb_build_object('kind','hours_request','requestId',v_id,'awardedHoursEntryId',v_entry)) returning id into v_history;
 elsif p_card_id like 'att:%' then
   v_id := substring(p_card_id from 5)::uuid; select * into v_signup from public.signups where id=v_id for update;
   if not found then return jsonb_build_object('ok',false,'message','That signup is gone.'); end if;
   select * into v_opp from public.opportunities where id=v_signup.opportunity_id for update;
   if v_yes and v_signup.attended is true then return jsonb_build_object('ok',false,'message','Attendance is already marked present.'); end if;
   if v_yes and v_signup.state <> 'active' then raise exception 'That student is on the waitlist — move them into a confirmed spot before marking attendance.'; end if;
   update public.signups set attended=v_yes where id=v_id;
   if v_yes then insert into public.hours_entries(student_email,student_name,signup_id,opportunity_id,opportunity_title,hours,source,note,created_by) values(v_signup.student_email,v_signup.student_name,v_id,v_opp.id,v_opp.title,v_opp.hours_value+v_opp.bonus_hours,'attendance',case when v_opp.bonus_hours>0 then v_opp.hours_value||'h base + '||v_opp.bonus_hours||'h bonus' else null end,p_actor) on conflict (signup_id) where signup_id is not null do nothing returning id into v_entry; else delete from public.hours_entries where signup_id=v_id; end if;
   v_message := v_signup.student_name||case when v_yes then ' marked present' else ' marked absent' end;
   insert into public.audit_log(actor,action,entity,entity_id,detail) values(p_actor,'signup.attendance','signup',v_id,v_message);
   insert into public.triage_history(session_id,card_id,kind,decision,summary,actor,revert_data) values(p_session_id,p_card_id,'attendance',p_decision,v_message,p_actor,jsonb_build_object('kind','attendance','signupId',v_id,'awardedHoursEntryId',v_entry)) returning id into v_history;
 else return jsonb_build_object('ok',false,'message','Unknown card.'); end if;
 return jsonb_build_object('ok',true,'message',v_message,'history_id',v_history);
end; $$;

create or replace function public.undo_triage_credit_decision(p_history_id uuid,p_actor text)
returns jsonb language plpgsql security definer set search_path = public, pg_catalog as $$
declare h public.triage_history%rowtype; v_id uuid; v_entry uuid;
begin
 select * into h from public.triage_history where id=p_history_id for update;
 if not found then return jsonb_build_object('ok',false,'message','That decision is gone.'); end if;
 if h.reverted_at is not null then return jsonb_build_object('ok',false,'message','Already undone.'); end if;
 if h.revert_data->>'kind'='attendance' then
   v_id:=(h.revert_data->>'signupId')::uuid; perform 1 from public.signups where id=v_id and attended=(h.decision='yes') for update;
   if not found then return jsonb_build_object('ok',false,'message','Attendance has changed since — undo it by hand instead.'); end if;
   if h.decision='yes' and h.revert_data->>'awardedHoursEntryId' is null then return jsonb_build_object('ok',false,'message','Attendance credit was not created by this decision.'); end if;
   update public.signups set attended=null where id=v_id;
   if h.decision='yes' then delete from public.hours_entries where id=(h.revert_data->>'awardedHoursEntryId')::uuid and signup_id=v_id; else delete from public.hours_entries where signup_id=v_id; end if;
 elsif h.revert_data->>'kind'='hours_request' then
   v_id:=(h.revert_data->>'requestId')::uuid; perform 1 from public.hours_requests where id=v_id and status=case when h.decision='yes' then 'approved' else 'denied' end for update;
   if not found then return jsonb_build_object('ok',false,'message','That request has changed since — undo it by hand instead.'); end if;
   update public.hours_requests set status='pending',resolved_at=null,resolved_by=null where id=v_id;
   if h.revert_data->>'awardedHoursEntryId' is not null then delete from public.hours_entries where id=(h.revert_data->>'awardedHoursEntryId')::uuid; end if;
 else return jsonb_build_object('ok',false,'message','That decision cannot be undone here.'); end if;
 insert into public.audit_log(actor,action,entity,entity_id,detail) values(p_actor,'triage.undo','triage_history',p_history_id,'Undid triage credit decision');
 update public.triage_history set reverted_at=now(),reverted_by=p_actor where id=p_history_id;
 return jsonb_build_object('ok',true,'message','Undone.');
end; $$;

revoke all on function public.apply_series_schedule_reconciliation(uuid,uuid,text,uuid,text,jsonb,jsonb,jsonb,uuid[]) from public, anon, authenticated;
revoke all on function public.resolve_triage_credit_decision(text,text,text,text) from public, anon, authenticated;
revoke all on function public.undo_triage_credit_decision(uuid,text) from public, anon, authenticated;
grant execute on function public.apply_series_schedule_reconciliation(uuid,uuid,text,uuid,text,jsonb,jsonb,jsonb,uuid[]) to service_role;
grant execute on function public.resolve_triage_credit_decision(text,text,text,text) to service_role;
grant execute on function public.undo_triage_credit_decision(uuid,text) to service_role;

-- Direct staff attendance shares the exact same locked attendance/ledger/audit
-- transition as triage, but deliberately does not leave a user-facing undo card.
create or replace function public.set_attendance_atomic(p_signup_id uuid,p_attended boolean,p_actor text)
returns void language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_result jsonb;
begin
  v_result := public.resolve_triage_credit_decision('att:' || p_signup_id::text, case when p_attended then 'yes' else 'no' end, p_actor, 'direct-attendance:' || gen_random_uuid()::text);
  if not coalesce((v_result->>'ok')::boolean, false) and v_result->>'message' <> 'Attendance is already marked present.' then raise exception '%', coalesce(v_result->>'message', 'attendance update failed'); end if;
  delete from public.triage_history where id = (v_result->>'history_id')::uuid;
end; $$;
revoke all on function public.set_attendance_atomic(uuid,boolean,text) from public, anon, authenticated;
grant execute on function public.set_attendance_atomic(uuid,boolean,text) to service_role;
