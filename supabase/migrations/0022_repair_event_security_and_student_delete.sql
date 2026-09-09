-- Forward repair for the event-plan tables and permanent student deletion RPC.
-- The app reaches both tables only through its server-side service-role client.

-- Explicitly deny direct API roles, including projects that inherited grants
-- outside this repository's migration history. RLS with no policies remains a
-- second boundary for non-bypassing roles.
revoke all on table public.opportunity_events, public.opportunity_series from public;
revoke all on table public.opportunity_events, public.opportunity_series from anon, authenticated;
grant select, insert, update, delete on table public.opportunity_events, public.opportunity_series to service_role;

alter table public.opportunity_events enable row level security;
alter table public.opportunity_series enable row level security;

-- 0021 referenced public.student_profiles, which is not part of this schema;
-- profile fields live on public.students. Replacing the function is atomic and
-- preserves its existing security-definer, search-path, and execution contract.
create or replace function public.permanently_delete_student(
  p_email text,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(p_email));
  v_signup_ids uuid[];
  v_request_ids uuid[];
  v_hour_ids uuid[];
begin
  if not exists (select 1 from public.accounts where email = v_email) then
    raise exception 'No account found for that email.';
  end if;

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
  delete from public.hours_entries where student_email = v_email;
  delete from public.hours_requests where student_email = v_email;
  delete from public.signups where student_email = v_email;
  delete from public.students where email = v_email;
  delete from public.accounts where email = v_email;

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

revoke all on function public.permanently_delete_student(text, text) from public;
revoke all on function public.permanently_delete_student(text, text) from anon, authenticated;
grant execute on function public.permanently_delete_student(text, text) to service_role;
