-- #254 (epic #139): account email change and student directory upserts as RPCs.
-- Idempotent; applied by hand; NEVER apply to production without Josh. Needs 0030, 0033, 0037, 0038.
-- Rollback (manual): drop function public.change_account_email(text, text, text);
--   drop function public.upsert_student_profile(text, text, jsonb, boolean).
--
-- change_account_email moves accounts, roster and every table that references
-- roster(email) ON UPDATE CASCADE (students, signups, hours_entries,
-- hours_requests, student_messages) in one transaction, then writes the audit
-- row. The 0033 ledger guard permits student_email changes. A failure anywhere
-- rolls the whole move back. GZ009: no such account. GZ013: new email taken.
-- upsert_student_profile writes the students directory row: p_fields holds only
-- the columns to set (grade_level, student_id, asb_period, officer_scope,
-- officer_role); absent keys keep the stored value. p_if_rostered skips an email
-- with no roster row (staff) instead of failing the roster foreign key.
begin;

create or replace function public.change_account_email(
  p_from text,
  p_to text,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_from text := lower(btrim(p_from));
  v_to text := lower(btrim(p_to));
  v_rostered boolean;
begin
  if v_from = v_to then return; end if;
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);

  perform 1 from public.accounts where email = v_from for update;
  if not found then
    raise exception 'No account found for that email.' using errcode = 'GZ009';
  end if;
  perform 1 from public.roster where email = v_from for update;
  v_rostered := found;

  if exists (select 1 from public.accounts where email = v_to)
     or (v_rostered and exists (select 1 from public.roster where email = v_to)) then
    raise exception 'An account with that email already exists.' using errcode = 'GZ013';
  end if;

  update public.accounts set email = v_to, updated_at = now() where email = v_from;
  -- Cascades to students, signups, hours_entries, hours_requests, student_messages.
  if v_rostered then
    update public.roster set email = v_to where email = v_from;
  end if;

  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'account.email_change', 'account', v_to, 'Email changed from ' || v_from || ' to ' || v_to);
end;
$$;

alter function public.change_account_email(text, text, text) owner to postgres;
revoke all on function public.change_account_email(text, text, text) from public, anon, authenticated;
grant execute on function public.change_account_email(text, text, text) to service_role;

create or replace function public.upsert_student_profile(
  p_email text,
  p_name text,
  p_fields jsonb default '{}'::jsonb,
  p_if_rostered boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_email text := lower(btrim(p_email));
  v_fields jsonb := coalesce(p_fields, '{}'::jsonb);
begin
  if p_if_rostered and not exists (select 1 from public.roster where email = v_email) then
    return;
  end if;
  insert into public.students (email, name, grade_level, student_id, asb_period, officer_scope, officer_role)
  values (
    v_email, p_name,
    (v_fields ->> 'grade_level')::int,
    v_fields ->> 'student_id',
    v_fields ->> 'asb_period',
    coalesce(v_fields ->> 'officer_scope', 'none'),
    v_fields ->> 'officer_role'
  )
  on conflict (email) do update set
    name = excluded.name,
    grade_level = case when v_fields ? 'grade_level' then excluded.grade_level else public.students.grade_level end,
    student_id = case when v_fields ? 'student_id' then excluded.student_id else public.students.student_id end,
    asb_period = case when v_fields ? 'asb_period' then excluded.asb_period else public.students.asb_period end,
    officer_scope = case when v_fields ? 'officer_scope' then excluded.officer_scope else public.students.officer_scope end,
    officer_role = case when v_fields ? 'officer_role' then excluded.officer_role else public.students.officer_role end;
end;
$$;

alter function public.upsert_student_profile(text, text, jsonb, boolean) owner to postgres;
revoke all on function public.upsert_student_profile(text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.upsert_student_profile(text, text, jsonb, boolean) to service_role;

commit;
