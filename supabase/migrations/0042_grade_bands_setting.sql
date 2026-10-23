-- #202: app_settings.grade_bands, an ordered list of {min_hours, letter} that
-- turns a student's hours into a grade forecast. No new table: one more key,
-- checked here the way src/lib/data/core/grade-forecast.ts checks it
-- (validateGradeBands): at most 12 bands, hours 0..500 strictly ascending,
-- letters 1..3 characters and unique. An empty list means "no bands".

create or replace function public.valid_grade_bands(p_value jsonb)
returns boolean
language plpgsql
immutable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_band jsonb;
  v_hours numeric;
  v_prev numeric := -1;
  v_letters text[] := '{}';
  v_letter text;
begin
  if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 12 then
    return false;
  end if;
  for v_band in select * from jsonb_array_elements(p_value) loop
    if jsonb_typeof(v_band) <> 'object'
       or jsonb_typeof(v_band -> 'min_hours') is distinct from 'number'
       or jsonb_typeof(v_band -> 'letter') is distinct from 'string' then
      return false;
    end if;
    v_hours := (v_band ->> 'min_hours')::numeric;
    v_letter := v_band ->> 'letter';
    if v_hours < 0 or v_hours > 500 or v_hours <= v_prev then return false; end if;
    if v_letter <> btrim(v_letter) or char_length(v_letter) not between 1 and 3 or v_letter = any (v_letters) then
      return false;
    end if;
    v_prev := v_hours;
    v_letters := v_letters || v_letter;
  end loop;
  return true;
end;
$$;

revoke all on function public.valid_grade_bands(jsonb) from public, anon, authenticated;
grant execute on function public.valid_grade_bands(jsonb) to service_role;

alter table public.app_settings drop constraint if exists app_settings_key_check;
alter table public.app_settings
  add constraint app_settings_key_check
  check (key in ('hours_goal', 'school_year', 'advisor_label', 'bell_times', 'student_email_domain', 'grade_bands'));

-- Same single CASE as 0035 (the type test runs before the cast it protects),
-- plus the grade_bands arm.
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
      else jsonb_typeof(value) = 'string'
    end
  );

-- Seed bands; never overwrites what staff have set.
insert into public.app_settings (key, value, updated_by) values
  ('grade_bands', '[{"min_hours":5,"letter":"D"},{"min_hours":10,"letter":"C"},{"min_hours":15,"letter":"B"},{"min_hours":20,"letter":"A"}]'::jsonb, 'seed')
on conflict (key) do nothing;
