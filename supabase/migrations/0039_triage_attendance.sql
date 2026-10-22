-- Triage attendance cards go through set_attendance_bulk (#146/#140, epic #139).
-- Lives after 0033 on purpose: it keeps 0033's resolve_triage_credit_decision body
-- (hoursreq branch verbatim) and changes only the 'att:' branch.
-- Idempotent, one transaction. Rollback: re-apply the resolve_triage_credit_decision from 0033.
begin;

-- Built on the 0033 body (hoursreq branch verbatim, request_id idempotency); only 'att:' routes through bulk.
create or replace function public.resolve_triage_credit_decision(p_card_id text,p_decision text,p_actor text,p_session_id text)
returns jsonb language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_id uuid; v_req public.hours_requests%rowtype; v_signup public.signups%rowtype; v_history uuid; v_entry uuid; v_yes boolean := p_decision='yes'; v_message text;
begin
 perform set_config('gatsby.actor', p_actor, true);
 if p_decision not in ('yes','no') then raise exception 'invalid triage decision'; end if;
 if p_card_id like 'hoursreq:%' then
   v_id := substring(p_card_id from 10)::uuid; select * into v_req from public.hours_requests where id=v_id for update;
   if not found or v_req.status <> 'pending' then return jsonb_build_object('ok',false,'message','That request is gone.'); end if;
   update public.hours_requests set status=case when v_yes then 'approved' else 'denied' end,resolved_at=now(),resolved_by=p_actor where id=v_id;
   if v_yes then
     insert into public.hours_entries(student_email,student_name,hours,source,note,created_by,request_id) values(v_req.student_email,v_req.student_name,v_req.hours,'request',v_req.justification,p_actor,v_id)
       on conflict (request_id) where request_id is not null and voided_at is null do nothing returning id into v_entry;
   end if;
   v_message := case when v_yes then '+'||v_req.hours||'h approved for '||v_req.student_name else 'Denied request from '||v_req.student_name end;
   insert into public.audit_log(actor,action,entity,entity_id,detail) values(p_actor,case when v_yes then 'hours_request.approve' else 'hours_request.deny' end,'hours_request',v_id,v_message);
   insert into public.triage_history(session_id,card_id,kind,decision,summary,actor,revert_data) values(p_session_id,p_card_id,'hours_request',p_decision,v_message,p_actor,jsonb_build_object('kind','hours_request','requestId',v_id,'awardedHoursEntryId',v_entry)) returning id into v_history;
 elsif p_card_id like 'att:%' then
   v_id := substring(p_card_id from 5)::uuid; select * into v_signup from public.signups where id=v_id;
   if not found then return jsonb_build_object('ok',false,'message','That signup is gone.'); end if;
   if v_yes and v_signup.attended is true then return jsonb_build_object('ok',false,'message','Attendance is already marked present.'); end if;
   -- One attendance path: set_attendance_bulk locks, refuses waitlisted (GZ005) and writes the ledger.
   perform public.set_attendance_bulk(v_signup.opportunity_id, jsonb_build_array(jsonb_build_object('signup_id',v_id,'attended',v_yes)), p_actor, gen_random_uuid());
   select id into v_entry from public.hours_entries where signup_id=v_id and voided_at is null;
   v_message := v_signup.student_name||case when v_yes then ' marked present' else ' marked absent' end;
   insert into public.triage_history(session_id,card_id,kind,decision,summary,actor,revert_data) values(p_session_id,p_card_id,'attendance',p_decision,v_message,p_actor,jsonb_build_object('kind','attendance','signupId',v_id,'awardedHoursEntryId',case when v_yes then v_entry else null end)) returning id into v_history;
 else return jsonb_build_object('ok',false,'message','Unknown card.'); end if;
 return jsonb_build_object('ok',true,'message',v_message,'history_id',v_history);
end; $$;

revoke all on function public.resolve_triage_credit_decision(text, text, text, text) from public, anon, authenticated;
grant execute on function public.resolve_triage_credit_decision(text, text, text, text) to service_role;

commit;
