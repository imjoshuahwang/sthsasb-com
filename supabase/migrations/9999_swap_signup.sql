-- Move a signup between dates of one event in one transaction. A failed insert
-- rolls back the source cancellation and any waitlist promotion.
begin;

drop function if exists public.signup_atomic(uuid, text, boolean, uuid, text, boolean);

create function public.signup_atomic(
  p_opportunity_id uuid, p_email text, p_wants_reminder boolean, p_request_id uuid, p_actor text,
  p_staff_override boolean default false, p_from_signup_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare
  v_email text := lower(btrim(p_email));
  v_roster public.roster%rowtype; v_opp public.opportunities%rowtype; v_old public.opportunities%rowtype;
  v_sig public.signups%rowtype; v_source public.signups%rowtype; v_grades text; v_source_opp_id uuid;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select * into v_roster from public.roster where email = v_email and active;
  if not found then
    raise exception 'We can''t find you on the roster. See your ASB advisor.' using errcode = 'GZ009', detail = 'not_on_roster';
  end if;

  if p_from_signup_id is not null then
    -- Read the source id without a row lock, then lock both shifts in stable
    -- order. All signup/cancel writers lock their shift before signup rows.
    select opportunity_id into v_source_opp_id from public.signups where id = p_from_signup_id;
    if v_source_opp_id is null then
      raise exception 'That signup is no longer yours to move.' using errcode = 'GZ014', detail = 'source_missing';
    end if;
    perform 1 from public.opportunities where id in (v_source_opp_id, p_opportunity_id) order by id for update;
    select * into v_old from public.opportunities where id = v_source_opp_id;
    v_opp := public.gz_lock_and_gate(p_opportunity_id, false);
    select * into v_source from public.signups where id = p_from_signup_id for update;
    if not found or v_source.state <> 'active' or v_source.student_email <> v_email or v_source.opportunity_id <> v_old.id then
      raise exception 'That signup is no longer yours to move.' using errcode = 'GZ014', detail = 'source_not_owned_or_active';
    end if;
    if v_old.event_id is null or v_old.event_id <> v_opp.event_id or v_old.id = v_opp.id then
      raise exception 'Choose another time in the same event.' using errcode = 'GZ015', detail = 'different_event_or_same_shift';
    end if;
    if v_source.attended is not null or now() >= v_old.starts_at then
      raise exception 'This shift already started. Ask your ASB advisor to change it.' using errcode = 'GZ004', detail = 'cancel_cutoff';
    end if;
    if v_opp.confirmed_count >= v_opp.capacity then
      raise exception 'That time is full. You still have your original spot.' using errcode = 'GZ016', detail = 'target_full';
    end if;
    if exists (select 1 from public.signups where opportunity_id = v_opp.id and student_email = v_email and state = 'active') then
      raise exception 'You''re already signed up for this shift at that time.' using errcode = 'GZ003', detail = 'overlap';
    end if;
  else
    -- Existing signup behavior: replay under the target lock, then gate.
    v_opp := public.gz_lock_and_gate(p_opportunity_id, true);
    if p_request_id is not null then
      select * into v_sig from public.signups where client_request_id = p_request_id;
      if found then
        if v_sig.student_email <> v_email or v_sig.opportunity_id <> v_opp.id then
          raise exception 'That request was already used. Refresh and try again.' using errcode = 'GZ011', detail = 'request_id_reused';
        end if;
        return public.gz_signup_result(v_sig);
      end if;
    end if;
    select * into v_sig from public.signups where opportunity_id = v_opp.id and student_email = v_email and state = 'active';
    if found then return public.gz_signup_result(v_sig); end if;
    v_opp := public.gz_lock_and_gate(p_opportunity_id, coalesce(p_staff_override, false));
  end if;

  if v_opp.eligible_grades is not null and not (v_roster.grade_level = any (v_opp.eligible_grades)) and not (coalesce(p_staff_override, false) and p_from_signup_id is null) then
    select case when min(g) = max(g) then 'grade ' || min(g)
                when count(*) = max(g) - min(g) + 1 then 'grades ' || min(g) || '-' || max(g)
                else 'grades ' || string_agg(g::text, ', ' order by g) end
      into v_grades from unnest(v_opp.eligible_grades) g;
    raise exception 'This shift is for %.', v_grades using errcode = 'GZ002', detail = 'grade_not_eligible';
  end if;

  if p_from_signup_id is not null then
    -- Check every other active shift while A is still active. The exclusion
    -- constraint then protects the insert from a concurrent overlapping write.
    if exists (select 1 from public.signups s where s.student_email = v_email and s.state = 'active'
      and not s.overlap_exempt and s.id <> v_source.id and s.shift_range && v_opp.shift_range) then
      raise exception 'You''re already signed up for another shift at that time.' using errcode = 'GZ003', detail = 'overlap';
    end if;
    -- The overlap exclusion is immediate, so A must be cancelled before B's
    -- insert. Both changes remain invisible until commit and any error rolls
    -- the entire RPC back. Promote A only after B is confirmed.
    update public.signups set state = 'cancelled_self', cancelled_at = now(), state_changed_by = v_email,
      state_reason = 'moved to another time' where id = v_source.id;
  end if;

  v_sig := public.gz_place_signup(v_opp, v_email, v_roster.display_name, p_wants_reminder, p_request_id,
    p_actor, coalesce(p_staff_override, false) and p_from_signup_id is null);
  if p_from_signup_id is not null then
    if v_sig.slot <> 'confirmed' then
      raise exception 'That time is full. You still have your original spot.' using errcode = 'GZ016', detail = 'target_full';
    end if;
    if v_source.slot = 'confirmed' then perform public.gz_promote_waitlist(v_old.id); end if;
    insert into public.audit_log(actor, action, entity, entity_id, detail)
      values (v_email, 'signup.move', 'signup', v_sig.id::text, 'Moved from ' || v_old.title || ' to ' || v_opp.title);
  end if;
  return public.gz_signup_result(v_sig);
end $$;

-- Use the same promotion behavior as cancel_signup; this helper is private.
create function public.gz_promote_waitlist(p_opportunity_id uuid) returns void
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_head uuid;
begin
  select id into v_head from public.signups where opportunity_id = p_opportunity_id
    and state = 'active' and slot = 'waitlist' order by seq limit 1 for update;
  if v_head is not null then
    update public.signups set slot = 'confirmed', promoted_at = now() where id = v_head;
    insert into public.notifications(student_email, kind, body)
      select student_email, 'promoted', 'A spot opened up. You are confirmed for ' || o.title || '.'
      from public.signups s join public.opportunities o on o.id = s.opportunity_id where s.id = v_head;
  end if;
end $$;

revoke all on function public.signup_atomic(uuid,text,boolean,uuid,text,boolean,uuid), public.gz_promote_waitlist(uuid)
  from public, anon, authenticated;
grant execute on function public.signup_atomic(uuid,text,boolean,uuid,text,boolean,uuid) to service_role;
commit;
