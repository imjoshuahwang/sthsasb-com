-- #316: clearing an already unbound phone must not write an audit row.
begin;

create or replace function public.clear_checkin_device(p_signup_id uuid, p_actor text, p_reason text)
returns void
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_sig public.signups%rowtype;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select * into v_sig from public.signups where id = p_signup_id for update;
  if not found then raise exception 'That signup is gone.'; end if;
  if v_sig.checkin_device is null then
    return;
  end if;
  update public.signups set checkin_device = null where id = p_signup_id;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'signup.checkin_device_clear', 'signup', p_signup_id::text,
            v_sig.student_name || ' phone cleared: ' || coalesce(nullif(btrim(p_reason), ''), 'no reason given'));
end $$;

commit;
