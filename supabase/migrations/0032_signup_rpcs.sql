-- Signup RPCs (#146/#154/#140, epic #139): signup_atomic, cancel_signup, set_attendance_bulk.
-- set_attendance_atomic and resolve_triage_credit_decision become thin wrappers over
-- set_attendance_bulk (same signatures and return shapes), which fixes the 0023 bug
-- that let a waitlisted student be marked present.
-- Lock order everywhere: opportunity row(s) by id asc -> signups by id asc -> hours.
-- Errors: errcode GZxxx with the warm copy as message. Idempotent, one transaction.
-- Rollback: restore the 0023 bodies of set_attendance_atomic / resolve_triage_credit_decision,
--   then drop function signup_atomic, cancel_signup, set_attendance_bulk, gz_* helpers.
begin;

-- Internal seam (no grants): lock + gate, and slot placement. A later atomic "swap"
-- locks both opportunities in id order, then calls these per shift.
create or replace function public.gz_lock_and_gate(p_opportunity_id uuid, p_override boolean)
returns public.opportunities
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_opp public.opportunities%rowtype;
begin
  select * into v_opp from public.opportunities where id = p_opportunity_id for update;
  if not found then
    raise exception 'Signups for this shift are closed.' using errcode = 'GZ001', detail = 'shift_missing';
  end if;
  if not p_override and not (v_opp.status = 'open' and v_opp.archived_at is null and now() < v_opp.starts_at
                             and (v_opp.publish_at is null or v_opp.publish_at <= now())) then
    raise exception 'Signups for this shift are closed.' using errcode = 'GZ001', detail = 'shift_not_open';
  end if;
  return v_opp;
end $$;

create or replace function public.gz_signup_result(p_sig public.signups)
returns jsonb
language sql stable security definer set search_path = public, pg_catalog as $$
  select jsonb_build_object(
    'signup', to_jsonb(p_sig),
    'slot', p_sig.slot,
    'position', (select count(*) from public.signups s
                 where s.opportunity_id = p_sig.opportunity_id and s.state = 'active' and s.slot = p_sig.slot and s.seq <= p_sig.seq),
    'warnings', '[]'::jsonb)
$$;

create or replace function public.gz_place_signup(
  p_opp public.opportunities, p_email text, p_name text, p_wants_reminder boolean,
  p_request_id uuid, p_actor text, p_override boolean
) returns public.signups
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_sig public.signups%rowtype; v_clash text; v_slot text; v_exempt boolean := false;
begin
  select o.title into v_clash from public.signups s join public.opportunities o on o.id = s.opportunity_id
   where s.student_email = p_email and s.state = 'active' and not s.overlap_exempt
     and s.opportunity_id <> p_opp.id and s.shift_range && p_opp.shift_range limit 1;
  if v_clash is not null then
    if not p_override then
      raise exception 'You''re already signed up for % at that time.', v_clash using errcode = 'GZ003', detail = 'overlap';
    end if;
    v_exempt := true;
  end if;
  v_slot := case when p_opp.confirmed_count < p_opp.capacity then 'confirmed' else 'waitlist' end;
  if v_slot = 'waitlist' and p_override then
    update public.opportunities set capacity = capacity + 1 where id = p_opp.id;
    insert into public.audit_log(actor, action, entity, entity_id, detail)
      values (p_actor, 'signup.override_capacity', 'opportunity', p_opp.id::text, 'Staff walk-in raised capacity to ' || (p_opp.capacity + 1));
    v_slot := 'confirmed';
  end if;
  begin
    insert into public.signups(opportunity_id, student_email, student_name, state, wants_reminder, slot, overlap_exempt, client_request_id)
      values (p_opp.id, p_email, p_name, 'active', coalesce(p_wants_reminder, false), v_slot, v_exempt, p_request_id)
      returning * into v_sig;
  exception when exclusion_violation then
    select o.title into v_clash from public.signups s join public.opportunities o on o.id = s.opportunity_id
     where s.student_email = p_email and s.state = 'active' and s.opportunity_id <> p_opp.id and s.shift_range && p_opp.shift_range limit 1;
    raise exception 'You''re already signed up for % at that time.', coalesce(v_clash, 'another shift') using errcode = 'GZ003', detail = 'overlap';
  end;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'signup.create', 'signup', v_sig.id::text, p_name || ' signed up (' || v_slot || ')');
  return v_sig;
end $$;

create or replace function public.signup_atomic(
  p_opportunity_id uuid, p_email text, p_wants_reminder boolean, p_request_id uuid, p_actor text,
  p_staff_override boolean default false
) returns jsonb
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare
  v_email text := lower(btrim(p_email));
  v_roster public.roster%rowtype; v_opp public.opportunities%rowtype; v_sig public.signups%rowtype; v_grades text;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select * into v_roster from public.roster where email = v_email and active;
  if not found then
    raise exception 'We can''t find you on the roster. See your ASB advisor.' using errcode = 'GZ009', detail = 'not_on_roster';
  end if;
  -- Lock first (override=true skips only the gate), replay under the lock so racing retries see each other
  -- and a retry after the gate would refuse still returns the original result, then gate for new signups.
  v_opp := public.gz_lock_and_gate(p_opportunity_id, true);
  if p_request_id is not null then
    select * into v_sig from public.signups where client_request_id = p_request_id;
    if found then return public.gz_signup_result(v_sig); end if;
  end if;
  select * into v_sig from public.signups where opportunity_id = v_opp.id and student_email = v_email and state = 'active';
  if found then return public.gz_signup_result(v_sig); end if;
  v_opp := public.gz_lock_and_gate(p_opportunity_id, coalesce(p_staff_override, false));
  if v_opp.eligible_grades is not null and not (v_roster.grade_level = any (v_opp.eligible_grades)) and not coalesce(p_staff_override, false) then
    select case when min(g) = max(g) then 'grade ' || min(g)
                when count(*) = max(g) - min(g) + 1 then 'grades ' || min(g) || '-' || max(g)
                else 'grades ' || string_agg(g::text, ', ' order by g) end
      into v_grades from unnest(v_opp.eligible_grades) g;
    raise exception 'This shift is for %.', v_grades using errcode = 'GZ002', detail = 'grade_not_eligible';
  end if;
  v_sig := public.gz_place_signup(v_opp, v_email, v_roster.display_name, p_wants_reminder, p_request_id, p_actor, coalesce(p_staff_override, false));
  return public.gz_signup_result(v_sig);
end $$;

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

-- marks: [{signup_id, attended: true|false|null}]. Unknown keys (a later signed check-in token) are ignored.
create or replace function public.set_attendance_bulk(p_opportunity_id uuid, p_marks jsonb, p_actor text, p_batch_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare
  v_batch uuid := coalesce(p_batch_id, gen_random_uuid()); v_rows integer; v_opp public.opportunities%rowtype;
  v_ids uuid[]; v_sig public.signups%rowtype; m record; v_entries integer := 0; v_hours numeric;
begin
  perform set_config('gatsby.actor', p_actor, true);
  insert into public.hours_batches(id, kind, actor) values (v_batch, 'attendance_bulk', p_actor) on conflict (id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', true, 'batch_id', v_batch, 'replayed', true,
      'entry_count', (select entry_count from public.hours_batches where id = v_batch));
  end if;
  if jsonb_typeof(p_marks) <> 'array' then raise exception 'marks must be an array'; end if;
  select * into v_opp from public.opportunities where id = p_opportunity_id for update;
  if not found then raise exception 'That shift is gone.' using errcode = 'P0002'; end if;
  select array_agg(distinct (x->>'signup_id')::uuid) into v_ids from jsonb_array_elements(p_marks) x;
  perform 1 from public.signups where id = any (coalesce(v_ids, '{}')) order by id for update;
  if (select count(*) from public.signups where id = any (coalesce(v_ids, '{}')) and opportunity_id = p_opportunity_id)
     <> coalesce(array_length(v_ids, 1), 0) then
    raise exception 'A signup does not belong to this shift.' using errcode = 'P0002';
  end if;
  v_hours := v_opp.hours_value + v_opp.bonus_hours;
  for m in
    select distinct on ((x->>'signup_id')::uuid) (x->>'signup_id')::uuid as signup_id,
           case jsonb_typeof(x->'attended') when 'boolean' then (x->>'attended')::boolean else null end as attended
    from jsonb_array_elements(p_marks) x order by (x->>'signup_id')::uuid
  loop
    select * into v_sig from public.signups where id = m.signup_id;
    if m.attended is not null and not (v_sig.state = 'active' and v_sig.slot = 'confirmed') then
      raise exception 'Move them into a confirmed spot first.' using errcode = 'GZ005', detail = 'not_confirmed';
    end if;
    if v_sig.attended is not distinct from m.attended
       and (m.attended is distinct from true or exists (select 1 from public.hours_entries where signup_id = v_sig.id and voided_at is null)) then
      continue;
    end if;
    update public.signups set attended = m.attended where id = v_sig.id;
    if m.attended is true then
      if v_hours <> 0 then
        insert into public.hours_entries(student_email, student_name, signup_id, opportunity_id, opportunity_title, hours, source, note, created_by, batch_id)
          values (v_sig.student_email, v_sig.student_name, v_sig.id, v_opp.id, v_opp.title, v_hours, 'attendance',
                  case when v_opp.bonus_hours > 0 then v_opp.hours_value || 'h base + ' || v_opp.bonus_hours || 'h bonus' else null end, p_actor, v_batch)
          on conflict (signup_id) where signup_id is not null and voided_at is null do nothing;
        v_entries := v_entries + 1;
      end if;
    else
      update public.hours_entries set voided_at = now(), voided_by = p_actor, void_reason = 'attendance unmarked'
        where signup_id = v_sig.id and voided_at is null;
    end if;
    insert into public.audit_log(actor, action, entity, entity_id, detail)
      values (p_actor, 'signup.attendance', 'signup', v_sig.id::text,
              v_sig.student_name || case m.attended when true then ' marked present' when false then ' marked absent' else ' attendance cleared' end);
  end loop;
  update public.hours_batches set entry_count = v_entries where id = v_batch;
  return jsonb_build_object('ok', true, 'batch_id', v_batch, 'replayed', false, 'entry_count', v_entries);
end $$;

-- 0023 wrappers: same signatures and return shapes, one attendance path.
create or replace function public.set_attendance_atomic(p_signup_id uuid, p_attended boolean, p_actor text)
returns void
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_opp uuid;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select opportunity_id into v_opp from public.signups where id = p_signup_id;
  if not found then raise exception 'That signup is gone.'; end if;
  perform public.set_attendance_bulk(v_opp, jsonb_build_array(jsonb_build_object('signup_id', p_signup_id, 'attended', p_attended)), p_actor, gen_random_uuid());
end $$;

create or replace function public.resolve_triage_credit_decision(p_card_id text, p_decision text, p_actor text, p_session_id text)
returns jsonb
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_id uuid; v_req public.hours_requests%rowtype; v_signup public.signups%rowtype; v_history uuid; v_entry uuid; v_yes boolean := p_decision = 'yes'; v_message text;
begin
  perform set_config('gatsby.actor', p_actor, true);
  if p_decision not in ('yes', 'no') then raise exception 'invalid triage decision'; end if;
  if p_card_id like 'hoursreq:%' then
    v_id := substring(p_card_id from 10)::uuid; select * into v_req from public.hours_requests where id = v_id for update;
    if not found or v_req.status <> 'pending' then return jsonb_build_object('ok', false, 'message', 'That request is gone.'); end if;
    update public.hours_requests set status = case when v_yes then 'approved' else 'denied' end, resolved_at = now(), resolved_by = p_actor where id = v_id;
    if v_yes then insert into public.hours_entries(student_email, student_name, hours, source, note, created_by) values (v_req.student_email, v_req.student_name, v_req.hours, 'admin_manual', v_req.justification, p_actor) returning id into v_entry; end if;
    v_message := case when v_yes then '+' || v_req.hours || 'h approved for ' || v_req.student_name else 'Denied request from ' || v_req.student_name end;
    insert into public.audit_log(actor, action, entity, entity_id, detail) values (p_actor, case when v_yes then 'hours_request.approve' else 'hours_request.deny' end, 'hours_request', v_id, v_message);
    insert into public.triage_history(session_id, card_id, kind, decision, summary, actor, revert_data) values (p_session_id, p_card_id, 'hours_request', p_decision, v_message, p_actor, jsonb_build_object('kind', 'hours_request', 'requestId', v_id, 'awardedHoursEntryId', v_entry)) returning id into v_history;
  elsif p_card_id like 'att:%' then
    v_id := substring(p_card_id from 5)::uuid;
    select * into v_signup from public.signups where id = v_id;
    if not found then return jsonb_build_object('ok', false, 'message', 'That signup is gone.'); end if;
    if v_yes and v_signup.attended is true then return jsonb_build_object('ok', false, 'message', 'Attendance is already marked present.'); end if;
    perform public.set_attendance_bulk(v_signup.opportunity_id, jsonb_build_array(jsonb_build_object('signup_id', v_id, 'attended', v_yes)), p_actor, gen_random_uuid());
    select id into v_entry from public.hours_entries where signup_id = v_id and voided_at is null;
    v_message := v_signup.student_name || case when v_yes then ' marked present' else ' marked absent' end;
    insert into public.triage_history(session_id, card_id, kind, decision, summary, actor, revert_data) values (p_session_id, p_card_id, 'attendance', p_decision, v_message, p_actor, jsonb_build_object('kind', 'attendance', 'signupId', v_id, 'awardedHoursEntryId', case when v_yes then v_entry else null end)) returning id into v_history;
  else return jsonb_build_object('ok', false, 'message', 'Unknown card.'); end if;
  return jsonb_build_object('ok', true, 'message', v_message, 'history_id', v_history);
end $$;

revoke all on function public.gz_lock_and_gate(uuid, boolean), public.gz_signup_result(public.signups),
  public.gz_place_signup(public.opportunities, text, text, boolean, uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.signup_atomic(uuid, text, boolean, uuid, text, boolean),
  public.cancel_signup(uuid, text, boolean, text, text),
  public.set_attendance_bulk(uuid, jsonb, text, uuid),
  public.set_attendance_atomic(uuid, boolean, text),
  public.resolve_triage_credit_decision(text, text, text, text) from public, anon, authenticated;
grant execute on function public.signup_atomic(uuid, text, boolean, uuid, text, boolean),
  public.cancel_signup(uuid, text, boolean, text, text),
  public.set_attendance_bulk(uuid, jsonb, text, uuid),
  public.set_attendance_atomic(uuid, boolean, text),
  public.resolve_triage_credit_decision(text, text, text, text) to service_role;

commit;
