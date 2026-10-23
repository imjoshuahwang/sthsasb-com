-- #211: app_settings.at_risk_lead_days (whole days, 1..60, default 14 in code)
-- and at_risk_period_hours(), the one pass behind the advisor at-risk list.
-- No new table. Earned hours use the v_student_totals filter from 0033
-- (not voided, not future-dated), summed per active roster student for the
-- school dates [p_from, p_to] (p_from null: from the beginning), plus the school
-- date of the last earned shift. Projection stays in TS (core/at-risk.ts).
-- Rollback: drop function public.at_risk_period_hours(date, date); restore the
-- 0046 key/value checks.

create or replace function public.at_risk_period_hours(p_from date, p_to date)
returns table (email text, name text, period_hours numeric, last_shift_on date)
language sql stable security definer set search_path = public, pg_catalog as $$
  select r.email,
    btrim(r.first_name || ' ' || r.last_name),
    coalesce(sum(h.hours) filter (
      where (h.created_at at time zone 'America/Los_Angeles')::date <= p_to
        and (p_from is null or (h.created_at at time zone 'America/Los_Angeles')::date >= p_from)), 0)::numeric,
    (max(h.created_at) filter (where h.hours > 0) at time zone 'America/Los_Angeles')::date
  from public.roster r
  left join public.hours_entries h
    on h.student_email = r.email and h.voided_at is null and h.created_at <= now()
  where r.active
  group by r.email, r.first_name, r.last_name
  order by r.email;
$$;

alter function public.at_risk_period_hours(date, date) owner to postgres;
revoke all on function public.at_risk_period_hours(date, date) from public, anon, authenticated;
grant execute on function public.at_risk_period_hours(date, date) to service_role;

alter table public.app_settings drop constraint if exists app_settings_key_check;
alter table public.app_settings
  add constraint app_settings_key_check
  check (key in ('hours_goal', 'school_year', 'advisor_label', 'bell_times', 'student_email_domain', 'grade_bands', 'grading_periods', 'at_risk_lead_days'));

-- Same single CASE as 0046, plus the at_risk_lead_days arm.
alter table public.app_settings drop constraint if exists app_settings_value_check;
alter table public.app_settings
  add constraint app_settings_value_check
  check (
    case key
      when 'hours_goal' then
        case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric between 1 and 500 else false end
      when 'school_year' then
        case when jsonb_typeof(value) = 'string' then (value #>> '{}') ~ '^\d{4}-\d{2}$' else false end
      when 'bell_times' then jsonb_typeof(value) = 'object'
      when 'grade_bands' then public.valid_grade_bands(value)
      when 'grading_periods' then public.valid_grading_periods(value)
      when 'at_risk_lead_days' then
        case when jsonb_typeof(value) = 'number' then (value #>> '{}') ~ '^\d+$' and (value #>> '{}')::numeric between 1 and 60 else false end
      else jsonb_typeof(value) = 'string'
    end
  );

