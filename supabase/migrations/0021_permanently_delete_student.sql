-- Permanently deletes one mistaken student registration and every record that
-- belongs to it. This RPC runs in one transaction, so a failed delete cannot
-- leave a half-removed student behind.
--
-- The final audit row intentionally contains no target name or email. It
-- records that a staff member performed a permanent deletion without keeping
-- the mistaken student's personal information after the deletion.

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

  delete from public.student_messages where student_email = v_email;
  delete from public.hours_entries where student_email = v_email;
  delete from public.hours_requests where student_email = v_email;
  delete from public.signups where student_email = v_email;
  delete from public.student_profiles where email = v_email;
  delete from public.students where email = v_email;
  delete from public.accounts where email = v_email;

  -- Remove prior student-identifying audit entries, then retain only a
  -- non-identifying record that the permanent-delete operation occurred.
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
grant execute on function public.permanently_delete_student(text, text) to service_role;
