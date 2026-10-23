-- #175: app_settings.table_leaderboard_visible (boolean; absent means visible).
-- Advisors set it false to hide the table leaderboard. No new table: standings
-- are computed in TS (core/table-standings.ts) from asb_tables and lta_records.
-- Rollback: restore the 0049 key/value checks (delete any
-- table_leaderboard_visible row first).

begin;

alter table public.app_settings drop constraint if exists app_settings_key_check;
alter table public.app_settings
  add constraint app_settings_key_check
  check (key in ('hours_goal', 'school_year', 'advisor_label', 'bell_times', 'student_email_domain', 'grade_bands', 'grading_periods', 'at_risk_lead_days', 'table_leaderboard_visible'));

-- Same single CASE as 0049, plus the table_leaderboard_visible arm.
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
      when 'table_leaderboard_visible' then jsonb_typeof(value) = 'boolean'
      else jsonb_typeof(value) = 'string'
    end
  );

commit;
