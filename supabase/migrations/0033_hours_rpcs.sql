-- Hours RPCs, ledger guard, v_student_totals (#158, #167, epic #139).
-- Idempotent; applied by hand; NEVER apply to production without Josh. Needs 0023, 0026, 0027, 0029, 0038.
-- permanently_delete_student is NOT touched: 0038 already sets gatsby.purge for it.
-- Rollback (manual, in order): drop trigger hours_entries_ledger_guard on public.hours_entries;
--   drop trigger hours_requests_pending_cap on public.hours_requests, then re-apply 0026 (insert-only trigger);
--   drop functions guard_hours_entries_ledger, adjust_hours_bulk(uuid,text[],numeric,text,text), undo_hours_batch(uuid,text);
--   re-apply 0027 (leaderboard_students) and 0023 (triage/attendance functions: delete-based);
--   drop view v_student_totals; alter table hours_entries drop constraint hours_entries_source_check,
--   then re-add check (source in ('attendance','admin_manual','gatsby')).
begin;

create or replace function public.guard_hours_entries_ledger()
returns trigger language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if tg_op = 'DELETE' then
    if current_setting('gatsby.purge', true) = 'on' then return old; end if;
    raise exception 'hours ledger is append-only; void instead' using errcode = 'GZ021';
  end if;
  -- Allowed: voided_* from null (void), the FK actions that null signup_id / opportunity_id, and student_email
  -- (account renames cascade via accounts(email) ON UPDATE CASCADE; 0038 audit_log records them).
  if (to_jsonb(new) - 'voided_at' - 'voided_by' - 'void_reason' - 'signup_id' - 'opportunity_id' - 'student_email')
       is distinct from (to_jsonb(old) - 'voided_at' - 'voided_by' - 'void_reason' - 'signup_id' - 'opportunity_id' - 'student_email')
     or (new.signup_id is not null and new.signup_id is distinct from old.signup_id)
     or (new.opportunity_id is not null and new.opportunity_id is distinct from old.opportunity_id)
     or (old.voided_at is not null
         and (new.voided_at is distinct from old.voided_at or new.voided_by is distinct from old.voided_by
              or new.void_reason is distinct from old.void_reason)) then
    raise exception 'hours ledger rows cannot be edited; void instead' using errcode = 'GZ021';
  end if;
  return new;
end $$;

drop trigger if exists hours_entries_ledger_guard on public.hours_entries;
create trigger hours_entries_ledger_guard before update or delete on public.hours_entries
  for each row execute function public.guard_hours_entries_ledger();

-- Credit requests become ledger rows with source 'request' (widen the 0001 inline check).
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'hours_entries_source_check' and conrelid = 'public.hours_entries'::regclass
             and pg_get_constraintdef(oid) not like '%request%') then
    alter table public.hours_entries drop constraint hours_entries_source_check;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'hours_entries_source_check' and conrelid = 'public.hours_entries'::regclass) then
    alter table public.hours_entries add constraint hours_entries_source_check
      check (source in ('attendance','admin_manual','gatsby','request')) not valid;
  end if;
end $$;

create index if not exists hours_entries_student_live_hours_idx on public.hours_entries (student_email) include (hours) where voided_at is null;
create index if not exists hours_entries_batch_id_idx on public.hours_entries (batch_id) where batch_id is not null;

-- Pending cap also fires when a request moves back to pending (triage undo).
create or replace function public.enforce_hours_requests_pending_cap()
returns trigger language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if new.status = 'pending' and not (tg_op = 'UPDATE' and old.status = 'pending') then
    perform pg_advisory_xact_lock(hashtext('hours_requests_pending:' || lower(new.student_email)));
    if (select count(*) from public.hours_requests
         where lower(student_email) = lower(new.student_email) and status = 'pending') >= 5 then
      raise exception 'too many pending hours requests (max 5)' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists hours_requests_pending_cap on public.hours_requests;
create trigger hours_requests_pending_cap before insert or update of status on public.hours_requests
  for each row execute function public.enforce_hours_requests_pending_cap();

create or replace function public.adjust_hours_bulk(p_batch_id uuid, p_emails text[], p_hours numeric, p_note text, p_actor text)
returns jsonb language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_emails text[]; v_bad text[]; v_new int; v_count int;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select coalesce(array_agg(distinct lower(btrim(e))), '{}') into v_emails from unnest(p_emails) e;
  if coalesce(array_length(v_emails, 1), 0) = 0 then raise exception 'Select at least one student.' using errcode = '22023'; end if;
  insert into public.hours_batches(id, kind, actor, note) values (p_batch_id, 'bulk_adjust', p_actor, p_note)
    on conflict (id) do nothing;
  get diagnostics v_new = row_count;
  if v_new = 0 then
    select entry_count into v_count from public.hours_batches where id = p_batch_id;
    return jsonb_build_object('batch_id', p_batch_id, 'inserted', 0, 'entry_count', v_count, 'replayed', true);
  end if;
  select coalesce(array_agg(e), '{}') into v_bad from unnest(v_emails) e
    where not exists (select 1 from public.roster r where r.email = e and coalesce((to_jsonb(r)->>'active')::boolean, true));
  if array_length(v_bad, 1) > 0 then
    raise exception 'Some students are not on the roster.' using errcode = 'GZ009', detail = array_to_string(v_bad, ',');
  end if;
  insert into public.hours_entries(student_email, student_name, hours, note, source, created_by, batch_id)
    select r.email, coalesce(nullif(btrim(to_jsonb(r)->>'display_name'), ''), r.email), p_hours, p_note, 'admin_manual', p_actor, p_batch_id
    from public.roster r where r.email = any(v_emails);
  get diagnostics v_count = row_count;
  update public.hours_batches set entry_count = v_count where id = p_batch_id;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'hours.bulk_adjust', 'hours_batch', p_batch_id::text, p_hours || 'h x ' || v_count);
  return jsonb_build_object('batch_id', p_batch_id, 'inserted', v_count);
end $$;

create or replace function public.undo_hours_batch(p_batch_id uuid, p_actor text)
returns jsonb language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare b public.hours_batches%rowtype; v_n int;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select * into b from public.hours_batches where id = p_batch_id for update;
  if not found then raise exception 'That batch does not exist.' using errcode = 'P0002'; end if;
  if b.undone_at is not null then raise exception 'That batch was already undone.' using errcode = 'GZ007'; end if;
  perform 1 from public.hours_entries where batch_id = p_batch_id order by id for update;
  update public.hours_entries set voided_at = now(), voided_by = p_actor, void_reason = 'batch undone'
    where batch_id = p_batch_id and voided_at is null;
  get diagnostics v_n = row_count;
  update public.hours_batches set undone_at = now(), undone_by = p_actor where id = p_batch_id;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'hours.batch_undo', 'hours_batch', p_batch_id::text, 'Voided ' || v_n || ' entries');
  return jsonb_build_object('voided', v_n);
end $$;

create or replace view public.v_student_totals as
  select h.student_email, sum(h.hours) as total_hours,
         (array_agg(h.student_name order by h.created_at desc, h.id desc))[1] as student_name
  from public.hours_entries h
  where h.voided_at is null and h.created_at <= now()
  group by h.student_email;
revoke all on public.v_student_totals from public, anon, authenticated;
grant select on public.v_student_totals to service_role;

-- 0023 credit functions, same signatures: un-tick, undo and request approval void instead of delete.
create or replace function public.resolve_triage_credit_decision(p_card_id text,p_decision text,p_actor text,p_session_id text)
returns jsonb language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_id uuid; v_req public.hours_requests%rowtype; v_signup public.signups%rowtype; v_opp public.opportunities%rowtype; v_history uuid; v_entry uuid; v_yes boolean := p_decision='yes'; v_message text;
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
   v_id := substring(p_card_id from 5)::uuid; select * into v_signup from public.signups where id=v_id for update;
   if not found then return jsonb_build_object('ok',false,'message','That signup is gone.'); end if;
   select * into v_opp from public.opportunities where id=v_signup.opportunity_id for update;
   if v_yes and v_signup.attended is true then return jsonb_build_object('ok',false,'message','Attendance is already marked present.'); end if;
   if v_yes and v_signup.state <> 'active' then raise exception 'That student is on the waitlist — move them into a confirmed spot before marking attendance.'; end if;
   update public.signups set attended=v_yes where id=v_id;
   if v_yes then
     insert into public.hours_entries(student_email,student_name,signup_id,opportunity_id,opportunity_title,hours,source,note,created_by) values(v_signup.student_email,v_signup.student_name,v_id,v_opp.id,v_opp.title,v_opp.hours_value+v_opp.bonus_hours,'attendance',case when v_opp.bonus_hours>0 then v_opp.hours_value||'h base + '||v_opp.bonus_hours||'h bonus' else null end,p_actor)
       on conflict (signup_id) where signup_id is not null and voided_at is null do nothing returning id into v_entry;
   else
     update public.hours_entries set voided_at=now(),voided_by=p_actor,void_reason='attendance unmarked' where signup_id=v_id and voided_at is null;
   end if;
   v_message := v_signup.student_name||case when v_yes then ' marked present' else ' marked absent' end;
   insert into public.audit_log(actor,action,entity,entity_id,detail) values(p_actor,'signup.attendance','signup',v_id,v_message);
   insert into public.triage_history(session_id,card_id,kind,decision,summary,actor,revert_data) values(p_session_id,p_card_id,'attendance',p_decision,v_message,p_actor,jsonb_build_object('kind','attendance','signupId',v_id,'awardedHoursEntryId',v_entry)) returning id into v_history;
 else return jsonb_build_object('ok',false,'message','Unknown card.'); end if;
 return jsonb_build_object('ok',true,'message',v_message,'history_id',v_history);
end; $$;

create or replace function public.undo_triage_credit_decision(p_history_id uuid,p_actor text)
returns jsonb language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare h public.triage_history%rowtype; v_id uuid;
begin
 perform set_config('gatsby.actor', p_actor, true);
 select * into h from public.triage_history where id=p_history_id for update;
 if not found then return jsonb_build_object('ok',false,'message','That decision is gone.'); end if;
 if h.reverted_at is not null then return jsonb_build_object('ok',false,'message','Already undone.'); end if;
 if h.revert_data->>'kind'='attendance' then
   v_id:=(h.revert_data->>'signupId')::uuid; perform 1 from public.signups where id=v_id and attended=(h.decision='yes') for update;
   if not found then return jsonb_build_object('ok',false,'message','Attendance has changed since — undo it by hand instead.'); end if;
   if h.decision='yes' and h.revert_data->>'awardedHoursEntryId' is null then return jsonb_build_object('ok',false,'message','Attendance credit was not created by this decision.'); end if;
   update public.signups set attended=null where id=v_id;
   if h.decision='yes' then
     update public.hours_entries set voided_at=now(),voided_by=p_actor,void_reason='triage undone' where id=(h.revert_data->>'awardedHoursEntryId')::uuid and signup_id=v_id and voided_at is null;
   else
     update public.hours_entries set voided_at=now(),voided_by=p_actor,void_reason='triage undone' where signup_id=v_id and voided_at is null;
   end if;
 elsif h.revert_data->>'kind'='hours_request' then
   v_id:=(h.revert_data->>'requestId')::uuid; perform 1 from public.hours_requests where id=v_id and status=case when h.decision='yes' then 'approved' else 'denied' end for update;
   if not found then return jsonb_build_object('ok',false,'message','That request has changed since — undo it by hand instead.'); end if;
   update public.hours_requests set status='pending',resolved_at=null,resolved_by=null where id=v_id;
   if h.revert_data->>'awardedHoursEntryId' is not null then
     update public.hours_entries set voided_at=now(),voided_by=p_actor,void_reason='triage undone' where id=(h.revert_data->>'awardedHoursEntryId')::uuid and voided_at is null;
   end if;
 else return jsonb_build_object('ok',false,'message','That decision cannot be undone here.'); end if;
 insert into public.audit_log(actor,action,entity,entity_id,detail) values(p_actor,'triage.undo','triage_history',p_history_id,'Undid triage credit decision');
 update public.triage_history set reverted_at=now(),reverted_by=p_actor where id=p_history_id;
 return jsonb_build_object('ok',true,'message','Undone.');
end; $$;

create or replace view public.leaderboard_totals as
select
  h.student_email,
  public.display_name(min(h.student_name)) as display_name,
  sum(h.hours)::numeric(8,2) as total_hours
from public.hours_entries h
where h.voided_at is null
group by h.student_email;

-- Single definition of earned totals: leaderboard_students selects from v_student_totals.
create or replace function public.leaderboard_students()
returns table (email text, name text, grade_level smallint, total_hours numeric)
language sql stable security definer set search_path = public, pg_catalog as $$
  with hours_names as (
    select distinct on (student_email) student_email, student_name
    from public.hours_entries order by student_email, created_at desc, id desc
  ),
  signup_names as (
    select distinct on (student_email) student_email, student_name
    from public.signups order by student_email, created_at desc, id desc
  ),
  people as (
    select s.email from public.students s
    union select student_email from public.hours_entries
    union select student_email from public.signups
  )
  select p.email,
    coalesce(nullif(btrim(s.name), ''), hn.student_name, sn.student_name, p.email),
    s.grade_level::smallint,
    coalesce(t.total_hours, 0)
  from people p
  left join public.students s on s.email = p.email
  left join public.v_student_totals t on t.student_email = p.email
  left join hours_names hn on hn.student_email = p.email
  left join signup_names sn on sn.student_email = p.email
  order by p.email;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.adjust_hours_bulk(uuid,text[],numeric,text,text)', 'public.undo_hours_batch(uuid,text)',
    'public.resolve_triage_credit_decision(text,text,text,text)', 'public.undo_triage_credit_decision(uuid,text)',
    'public.leaderboard_students()'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke all on function public.guard_hours_entries_ledger() from public, anon, authenticated, service_role;

commit;
