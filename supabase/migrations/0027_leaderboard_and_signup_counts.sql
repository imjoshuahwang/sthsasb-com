-- Issue #99: fast board and leaderboard under load.
-- Totals and counts are aggregated in Postgres so the app reads one row per
-- person / per opportunity instead of paging every hours_entries and signups row.

-- One row per known person: roster row, or anyone with a signup or hours row.
-- total_hours counts only earned rows (created_at <= now()), the same cutoff
-- as isEarned in src/lib/data/derive.ts. Ranking itself stays in derive.ts.
create or replace function public.leaderboard_students()
returns table (email text, name text, grade_level smallint, total_hours numeric)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with earned as (
    select student_email, sum(hours) as total
    from public.hours_entries
    where created_at <= now()
    group by student_email
  ),
  hours_names as (
    select distinct on (student_email) student_email, student_name
    from public.hours_entries
    order by student_email, created_at desc, id desc
  ),
  signup_names as (
    select distinct on (student_email) student_email, student_name
    from public.signups
    order by student_email, created_at desc, id desc
  ),
  people as (
    select s.email from public.students s
    union select student_email from public.hours_entries
    union select student_email from public.signups
  )
  select
    p.email,
    coalesce(nullif(btrim(s.name), ''), hn.student_name, sn.student_name, p.email),
    s.grade_level::smallint,
    coalesce(e.total, 0)
  from people p
  left join public.students s on s.email = p.email
  left join earned e on e.student_email = p.email
  left join hours_names hn on hn.student_email = p.email
  left join signup_names sn on sn.student_email = p.email
  order by p.email;
$$;

-- Active signup count per opportunity, for the given ids.
create or replace function public.active_signup_counts(p_ids uuid[])
returns table (opportunity_id uuid, active_count bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select opportunity_id, count(*)
  from public.signups
  where state = 'active' and opportunity_id = any(p_ids)
  group by opportunity_id
  order by opportunity_id;
$$;

revoke all on function public.leaderboard_students() from public;
revoke all on function public.leaderboard_students() from anon, authenticated;
grant execute on function public.leaderboard_students() to service_role;
revoke all on function public.active_signup_counts(uuid[]) from public;
revoke all on function public.active_signup_counts(uuid[]) from anon, authenticated;
grant execute on function public.active_signup_counts(uuid[]) to service_role;
