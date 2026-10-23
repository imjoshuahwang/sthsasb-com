-- One check-in per phone (#186, epic #139): signups.checkin_device, a partial unique
-- index, and two service-role RPCs. check_in_atomic is the student-initiated path: it
-- refuses a second student on the same device for the same shift (GZ013), then marks
-- attendance through set_attendance_bulk (the one ledger path). Staff marking goes
-- through set_attendance_bulk directly, which never reads or writes the device (the bypass).
-- clear_checkin_device frees a phone on one signup and writes an audit_log reason.
--
-- Idempotent. Rollback:
--   drop function if exists public.check_in_atomic(uuid, text, text);
--   drop function if exists public.clear_checkin_device(uuid, text, text);
--   drop index if exists public.signups_checkin_device_uniq;
--   alter table public.signups drop column if exists checkin_device;

begin;

alter table public.signups add column if not exists checkin_device text;

create unique index if not exists signups_checkin_device_uniq
  on public.signups (opportunity_id, checkin_device) where checkin_device is not null;

create or replace function public.check_in_atomic(p_signup_id uuid, p_device text, p_actor text)
returns void
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_sig public.signups%rowtype;
begin
  perform set_config('gatsby.actor', p_actor, true);
  if coalesce(btrim(p_device), '') = '' then raise exception 'A device id is required.' using errcode = '22023'; end if;
  select * into v_sig from public.signups where id = p_signup_id;
  if not found then raise exception 'That signup is gone.'; end if;
  -- Serialize racers on this shift; the unique index below is the backstop.
  perform 1 from public.opportunities where id = v_sig.opportunity_id for update;
  if exists (select 1 from public.signups where opportunity_id = v_sig.opportunity_id and checkin_device = p_device and id <> p_signup_id) then
    raise exception 'This phone already checked in someone else for this shift. Ask your ASB advisor.' using errcode = 'GZ013';
  end if;
  perform public.set_attendance_bulk(v_sig.opportunity_id,
    jsonb_build_array(jsonb_build_object('signup_id', p_signup_id, 'attended', true)), p_actor, gen_random_uuid());
  update public.signups set checkin_device = p_device where id = p_signup_id and checkin_device is null;
exception when unique_violation then
  if sqlerrm like '%signups_checkin_device_uniq%' then
    raise exception 'This phone already checked in someone else for this shift. Ask your ASB advisor.' using errcode = 'GZ013';
  end if;
  raise;
end $$;

create or replace function public.clear_checkin_device(p_signup_id uuid, p_actor text, p_reason text)
returns void
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_sig public.signups%rowtype;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select * into v_sig from public.signups where id = p_signup_id for update;
  if not found then raise exception 'That signup is gone.'; end if;
  update public.signups set checkin_device = null where id = p_signup_id;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'signup.checkin_device_clear', 'signup', p_signup_id::text,
            v_sig.student_name || ' phone cleared: ' || coalesce(nullif(btrim(p_reason), ''), 'no reason given'));
end $$;

revoke all on function public.check_in_atomic(uuid, text, text), public.clear_checkin_device(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.check_in_atomic(uuid, text, text), public.clear_checkin_device(uuid, text, text)
  to service_role;

commit;
