-- 0045: in-app notifications (#155, epic #139). Idempotent, one transaction.
-- Written in the same transaction as waitlist promotion (cancel_signup) and hours-request
-- resolution (resolve_triage_credit_decision). Both functions below are the live bodies
-- (0032 and 0039) plus one insert each. No email, no push.
-- permanently_delete_student is the live 0030 body (0038 only patches a body that lacks
-- gatsby.purge) plus one explicit notifications delete, belt-and-braces beside the roster FK cascade.
-- No audit trigger on purpose (bodies name events, not PII).
-- Rollback: re-apply cancel_signup from 0032, resolve_triage_credit_decision from 0039 and
-- permanently_delete_student from 0030,
-- then drop table public.notifications.
begin;

create table if not exists public.notifications (
  id            uuid primary key default gen_random_uuid(),
  student_email text not null references public.roster(email) on delete cascade on update cascade,
  kind          text not null check (kind in ('promoted','hours_approved','hours_denied')),
  body          text not null check (char_length(btrim(body)) > 0),
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists notifications_recipient_idx on public.notifications (student_email, created_at desc);
alter table public.notifications enable row level security;
revoke all on public.notifications from public, anon, authenticated;
grant select, insert, update, delete on public.notifications to service_role;

create or replace function public.cancel_signup(
  p_signup_id uuid, p_actor text, p_as_staff boolean default false, p_reason text default null, p_student_message text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_sig public.signups%rowtype; v_opp public.opportunities%rowtype; v_head uuid; v_was_confirmed boolean;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select opportunity_id into v_sig.opportunity_id from public.signups where id = p_signup_id;
  if not found then raise exception 'That signup is gone.' using errcode = 'P0002'; end if;
  select * into v_opp from public.opportunities where id = v_sig.opportunity_id for update;
  select * into v_sig from public.signups where id = p_signup_id for update;
  if not coalesce(p_as_staff, false) and lower(v_sig.student_email) <> lower(btrim(p_actor)) then
    raise exception 'We can''t find you on the roster. See your ASB advisor.' using errcode = 'GZ009', detail = 'not_owner';
  end if;
  if v_sig.state <> 'active' then return jsonb_build_object('ok', true, 'noop', true); end if;
  if not coalesce(p_as_staff, false) then
    if v_sig.attended is not null or now() >= v_opp.starts_at then
      raise exception 'This shift already started. Ask your ASB advisor to change it.' using errcode = 'GZ004', detail = 'cancel_cutoff';
    end if;
  end if;
  v_was_confirmed := v_sig.slot = 'confirmed';
  if v_sig.attended is not null then
    update public.hours_entries set voided_at = now(), voided_by = p_actor, void_reason = 'signup cancelled'
      where signup_id = v_sig.id and voided_at is null;
  end if;
  update public.signups set state = case when coalesce(p_as_staff, false) then 'removed_admin' else 'cancelled_self' end,
      attended = null, cancelled_at = now(), state_changed_by = p_actor, state_reason = p_reason
    where id = v_sig.id;
  if v_was_confirmed then
    select id into v_head from public.signups
      where opportunity_id = v_opp.id and state = 'active' and slot = 'waitlist' order by seq limit 1 for update;
    if v_head is not null then
      update public.signups set slot = 'confirmed', promoted_at = now() where id = v_head;
      insert into public.notifications(student_email, kind, body)
        select student_email, 'promoted', 'A spot opened up. You are confirmed for ' || v_opp.title || '.' from public.signups where id = v_head;
    end if;
  end if;
  if p_student_message is not null and btrim(p_student_message) <> '' then
    insert into public.student_messages(student_email, body, author, signup_id) values (v_sig.student_email, p_student_message, p_actor, v_sig.id);
  end if;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, case when coalesce(p_as_staff, false) then 'signup.remove' else 'signup.cancel' end, 'signup', v_sig.id::text,
            v_sig.student_name || ' ' || case when coalesce(p_as_staff, false) then 'removed' else 'cancelled' end || coalesce(': ' || p_reason, ''));
  return jsonb_build_object('ok', true, 'signup_id', v_sig.id, 'promoted_signup_id', v_head);
end $$;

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
   insert into public.notifications(student_email,kind,body) values(v_req.student_email,case when v_yes then 'hours_approved' else 'hours_denied' end,case when v_yes then v_req.hours||'h approved. It is on your total.' else 'Your '||v_req.hours||'h request was denied. Ask your ASB advisor.' end);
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
  v_email text := lower(btrim(p_email));
  v_signup_ids uuid[];
  v_request_ids uuid[];
  v_hour_ids uuid[];
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);

  -- Lock the parent before taking child snapshots: a concurrent child write
  -- holds a key-share lock on this row, so it finishes first or waits and then
  -- fails its foreign-key check.
  perform 1 from public.roster where email = v_email for update;
  if not found then
    raise exception 'No student found for that email.' using errcode = 'GZ009';
  end if;
  perform set_config('gatsby.purge', 'on', true);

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
  delete from public.notifications where student_email = v_email;
  delete from public.hours_entries where student_email = v_email;
  delete from public.hours_requests where student_email = v_email;
  delete from public.signups where student_email = v_email;
  delete from public.students where email = v_email;
  delete from public.accounts where email = v_email;
  delete from public.roster where email = v_email;

  delete from public.audit_log
  where actor = v_email
     or entity_id = v_email
     or entity_id in (select id::text from unnest(v_signup_ids) as ids(id))
     or entity_id in (select id::text from unnest(v_request_ids) as ids(id))
     or entity_id in (select id::text from unnest(v_hour_ids) as ids(id));
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'student.permanently_deleted', 'student', 'permanently-deleted',
    'A student record was permanently deleted');
end;
$$;

alter function public.permanently_delete_student(text, text) owner to postgres;
revoke all on function public.permanently_delete_student(text, text) from public, anon, authenticated;
grant execute on function public.permanently_delete_student(text, text) to service_role;

revoke all on function public.cancel_signup(uuid, text, boolean, text, text) from public, anon, authenticated;
grant execute on function public.cancel_signup(uuid, text, boolean, text, text) to service_role;
revoke all on function public.resolve_triage_credit_decision(text, text, text, text) from public, anon, authenticated;
grant execute on function public.resolve_triage_credit_decision(text, text, text, text) to service_role;

commit;
