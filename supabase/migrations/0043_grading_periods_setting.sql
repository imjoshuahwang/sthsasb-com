-- #203: app_settings.grading_periods, an ordered list of {name, closes_on,
-- target_hours} behind the pace line on the student home. No new table: one
-- more key, checked here the way src/lib/data/core/pace-line.ts checks it
-- (validateGradingPeriods): at most 8 periods, names 1..20 characters and
-- unique, closes_on real ISO dates strictly ascending, target above 0 up to
-- 500. An empty list means "no periods".

create or replace function public.valid_grading_periods(p_value jsonb)
returns boolean
language plpgsql
immutable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_period jsonb;
  v_name text;
  v_closes text;
  v_target numeric;
  v_prev text := '';
  v_names text[] := '{}';
begin
  if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 8 then
    return false;
  end if;
  for v_period in select * from jsonb_array_elements(p_value) loop
    if jsonb_typeof(v_period) <> 'object'
       or jsonb_typeof(v_period -> 'name') is distinct from 'string'
       or jsonb_typeof(v_period -> 'closes_on') is distinct from 'string'
       or jsonb_typeof(v_period -> 'target_hours') is distinct from 'number' then
      return false;
    end if;
    v_name := v_period ->> 'name';
    v_closes := v_period ->> 'closes_on';
    v_target := (v_period ->> 'target_hours')::numeric;
    if v_name <> btrim(v_name) or char_length(v_name) not between 1 and 20 or v_name = any (v_names) then
      return false;
    end if;
    if v_closes !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
    begin
      if to_char(v_closes::date, 'YYYY-MM-DD') <> v_closes then return false; end if;
    exception when others then
      return false;
    end;
    if v_target <= 0 or v_target > 500 or v_closes <= v_prev then return false; end if;
    v_prev := v_closes;
    v_names := v_names || v_name;
  end loop;
  return true;
end;
$$;

revoke all on function public.valid_grading_periods(jsonb) from public, anon, authenticated;
grant execute on function public.valid_grading_periods(jsonb) to service_role;

alter table public.app_settings drop constraint if exists app_settings_key_check;
alter table public.app_settings
  add constraint app_settings_key_check
  check (key in ('hours_goal', 'school_year', 'advisor_label', 'bell_times', 'student_email_domain', 'grade_bands', 'grading_periods'));

-- Same single CASE as 0042, plus the grading_periods arm.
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
      else jsonb_typeof(value) = 'string'
    end
  );

-- Seed periods; never overwrites what staff have set.
insert into public.app_settings (key, value, updated_by) values
  ('grading_periods', '[{"name":"S1","closes_on":"2026-12-18","target_hours":12},{"name":"S2","closes_on":"2027-06-03","target_hours":13}]'::jsonb, 'seed')
on conflict (key) do nothing;
