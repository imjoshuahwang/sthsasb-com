-- Walk-ins (#151, epic #139): add_walkin_atomic. Staff check a student in at an event:
-- create their signup if they have none, then mark it attended, in ONE transaction.
-- The opportunity row lock is taken BEFORE the capacity count, so two staff adding the
-- last seat cannot both pass. (signup_atomic's staff override would raise capacity
-- instead of refusing; walk-ins never do, so the count is checked here first.)
-- Walk-ins intentionally skip the shift-started gate: staff choose to add them.
-- Errors: GZ025 'Event is full' (409); everything else is signup_atomic's / set_attendance_atomic's.
-- Rollback: drop function public.add_walkin_atomic(uuid, text, text);
begin;

create or replace function public.add_walkin_atomic(p_opportunity_id uuid, p_email text, p_actor text)
returns jsonb
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare
  v_email text := lower(btrim(p_email));
  v_opp public.opportunities%rowtype; v_res jsonb; v_existing boolean;
begin
  perform set_config('gatsby.actor', p_actor, true);
  if not exists (select 1 from public.roster where email = v_email and active) then
    raise exception 'We can''t find you on the roster. See your ASB advisor.' using errcode = 'GZ009', detail = 'not_on_roster';
  end if;
  v_opp := public.gz_lock_and_gate(p_opportunity_id, true);
  v_existing := exists (select 1 from public.signups where opportunity_id = v_opp.id and student_email = v_email and state = 'active');
  if not v_existing and v_opp.confirmed_count >= v_opp.capacity then
    raise exception 'Event is full' using errcode = 'GZ025', detail = 'event_full';
  end if;
  v_res := public.signup_atomic(v_opp.id, v_email, false, null, p_actor, true);
  perform public.set_attendance_atomic((v_res->'signup'->>'id')::uuid, true, p_actor);
  return v_res || jsonb_build_object('created', not v_existing);
end $$;

revoke all on function public.add_walkin_atomic(uuid, text, text) from public, anon, authenticated;
grant execute on function public.add_walkin_atomic(uuid, text, text) to service_role;

commit;
