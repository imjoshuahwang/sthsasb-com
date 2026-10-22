-- Settings and school calendar (#181, epic #139, ADR 0002).
--
-- app_settings: the few values staff tune (hours goal, school year, bell
-- times...) with per-key CHECKs so a bad value cannot be stored.
-- school_days: every school weekday typed regular / odd / even / minimum /
-- no_school, seeded with the Santa Teresa 2026-27 calendar. Days are local
-- calendar dates. 'seed' rows may be edited by staff (source becomes 'staff');
-- re-running this migration never overwrites a staff edit.
--
-- Idempotent and self-contained: safe to apply twice, before or after the
-- other 003x migrations. slip_kinds / permission_slips are NOT here; they land
-- in a later issue.

-- ---------------------------------------------------------------- app_settings
create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_by text not null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings drop constraint if exists app_settings_key_check;
delete from public.app_settings
  where key = 'school_email_domain'
    and exists (select 1 from public.app_settings where key = 'student_email_domain');
update public.app_settings set key = 'student_email_domain' where key = 'school_email_domain';
alter table public.app_settings
  add constraint app_settings_key_check
  check (key in ('hours_goal', 'school_year', 'advisor_label', 'bell_times', 'student_email_domain'));

-- One CASE so the type test always runs before the cast it protects.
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
      else jsonb_typeof(value) = 'string'
    end
  );

alter table public.app_settings enable row level security;
revoke all on public.app_settings from public, anon, authenticated;
grant select, insert, update, delete on public.app_settings to service_role;

-- ----------------------------------------------------------------- school_days
create table if not exists public.school_days (
  day         date primary key,
  school_year text not null,
  day_type    text not null,
  note        text,
  source      text not null default 'staff'
);

alter table public.school_days drop constraint if exists school_days_school_year_check;
alter table public.school_days
  add constraint school_days_school_year_check check (school_year ~ '^\d{4}-\d{2}$');
alter table public.school_days drop constraint if exists school_days_day_type_check;
alter table public.school_days
  add constraint school_days_day_type_check check (day_type in ('regular', 'odd', 'even', 'minimum', 'no_school'));
alter table public.school_days drop constraint if exists school_days_note_check;
alter table public.school_days
  add constraint school_days_note_check check (char_length(note) <= 200);
alter table public.school_days drop constraint if exists school_days_source_check;
alter table public.school_days
  add constraint school_days_source_check check (source in ('seed', 'staff'));

create index if not exists school_days_year_day_idx on public.school_days (school_year, day);

alter table public.school_days enable row level security;
revoke all on public.school_days from public, anon, authenticated;
grant select, insert, update, delete on public.school_days to service_role;

-- --------------------------------------------------------------------- writers
-- GZ180 = missing actor, GZ181 = bad day or day type. Everything else (bad
-- note length, bad setting value) is the table CHECK, SQLSTATE 23514.
create or replace function public.set_school_day(
  p_day date,
  p_day_type text,
  p_note text,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_year text;
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);
  if coalesce(trim(p_actor), '') = '' then
    raise exception 'An actor is required.' using errcode = 'GZ180';
  end if;
  if p_day is null or p_day_type is null
     or p_day_type not in ('regular', 'odd', 'even', 'minimum', 'no_school') then
    raise exception 'A day and a valid day type are required.' using errcode = 'GZ181';
  end if;
  -- School year rolls over on July 1.
  v_year := case when extract(month from p_day) >= 7
                 then extract(year from p_day)::int || '-' || lpad(((extract(year from p_day)::int + 1) % 100)::text, 2, '0')
                 else (extract(year from p_day)::int - 1) || '-' || lpad((extract(year from p_day)::int % 100)::text, 2, '0')
            end;
  insert into public.school_days (day, school_year, day_type, note, source)
  values (p_day, v_year, p_day_type, nullif(trim(p_note), ''), 'staff')
  on conflict (day) do update
    set day_type = excluded.day_type, note = excluded.note, source = 'staff';
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'calendar.set_day', 'school_day', p_day::text,
          'Set ' || p_day::text || ' to ' || p_day_type);
end;
$$;

create or replace function public.set_app_setting(
  p_key text,
  p_value jsonb,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);
  if coalesce(trim(p_actor), '') = '' then
    raise exception 'An actor is required.' using errcode = 'GZ180';
  end if;
  -- Unknown key or bad value is rejected by the table CHECKs (23514).
  insert into public.app_settings (key, value, updated_by, updated_at)
  values (p_key, p_value, p_actor, now())
  on conflict (key) do update
    set value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'settings.set', 'app_setting', p_key, 'Changed setting ' || p_key);
end;
$$;

alter function public.set_school_day(date, text, text, text) owner to postgres;
alter function public.set_app_setting(text, jsonb, text) owner to postgres;
revoke all on function public.set_school_day(date, text, text, text) from public, anon, authenticated;
revoke all on function public.set_app_setting(text, jsonb, text) from public, anon, authenticated;
grant execute on function public.set_school_day(date, text, text, text) to service_role;
grant execute on function public.set_app_setting(text, jsonb, text) to service_role;

-- ------------------------------------------------------------------------ seed
-- School year 2026-27. The rows between the markers are generated from
-- src/lib/data/core/school-calendar-seed.ts; a test fails if they drift.
-- Re-running never touches a row staff have edited.
insert into public.app_settings (key, value, updated_by) values
  ('school_year', '"2026-27"'::jsonb, 'seed'),
  ('hours_goal', '25'::jsonb, 'seed')
on conflict (key) do nothing;

-- TODO(#181): minimum-day dates owed by Josh; only finals days typed minimum as placeholder; staff can mark more in-app (source 'staff')
insert into public.school_days (day, school_year, day_type, note, source) values
-- BEGIN GENERATED school_days seed
  ('2026-08-06', '2026-27', 'regular', 'FIRST DAY. ST calendar: All Classes (1-7) first week; bell times for this day NOT confirmed', 'seed'),
  ('2026-08-07', '2026-27', 'regular', 'All Classes (1-7) first week; bell times NOT confirmed', 'seed'),
  ('2026-08-10', '2026-27', 'regular', null, 'seed'),
  ('2026-08-11', '2026-27', 'odd', null, 'seed'),
  ('2026-08-12', '2026-27', 'regular', 'Welcome Rally in gym at lunch; rally bell times NOT confirmed', 'seed'),
  ('2026-08-13', '2026-27', 'odd', null, 'seed'),
  ('2026-08-14', '2026-27', 'even', null, 'seed'),
  ('2026-08-17', '2026-27', 'regular', null, 'seed'),
  ('2026-08-18', '2026-27', 'odd', null, 'seed'),
  ('2026-08-19', '2026-27', 'even', null, 'seed'),
  ('2026-08-20', '2026-27', 'odd', null, 'seed'),
  ('2026-08-21', '2026-27', 'even', null, 'seed'),
  ('2026-08-24', '2026-27', 'regular', null, 'seed'),
  ('2026-08-25', '2026-27', 'odd', null, 'seed'),
  ('2026-08-26', '2026-27', 'even', null, 'seed'),
  ('2026-08-27', '2026-27', 'odd', null, 'seed'),
  ('2026-08-28', '2026-27', 'even', null, 'seed'),
  ('2026-08-31', '2026-27', 'regular', null, 'seed'),
  ('2026-09-01', '2026-27', 'odd', null, 'seed'),
  ('2026-09-02', '2026-27', 'even', null, 'seed'),
  ('2026-09-03', '2026-27', 'odd', null, 'seed'),
  ('2026-09-04', '2026-27', 'even', null, 'seed'),
  ('2026-09-07', '2026-27', 'no_school', 'Labor Day', 'seed'),
  ('2026-09-08', '2026-27', 'odd', 'Labor Day week alternates odd/even (ST calendar)', 'seed'),
  ('2026-09-09', '2026-27', 'even', 'Labor Day week alternates odd/even (ST calendar)', 'seed'),
  ('2026-09-10', '2026-27', 'odd', 'Labor Day week alternates odd/even (ST calendar)', 'seed'),
  ('2026-09-11', '2026-27', 'even', 'Labor Day week alternates odd/even (ST calendar); end of grading period 1', 'seed'),
  ('2026-09-14', '2026-27', 'regular', null, 'seed'),
  ('2026-09-15', '2026-27', 'odd', null, 'seed'),
  ('2026-09-16', '2026-27', 'even', null, 'seed'),
  ('2026-09-17', '2026-27', 'odd', null, 'seed'),
  ('2026-09-18', '2026-27', 'even', null, 'seed'),
  ('2026-09-21', '2026-27', 'regular', null, 'seed'),
  ('2026-09-22', '2026-27', 'odd', null, 'seed'),
  ('2026-09-23', '2026-27', 'even', null, 'seed'),
  ('2026-09-24', '2026-27', 'odd', null, 'seed'),
  ('2026-09-25', '2026-27', 'even', null, 'seed'),
  ('2026-09-28', '2026-27', 'no_school', 'Fall Break', 'seed'),
  ('2026-09-29', '2026-27', 'no_school', 'Fall Break', 'seed'),
  ('2026-09-30', '2026-27', 'no_school', 'Fall Break', 'seed'),
  ('2026-10-01', '2026-27', 'no_school', 'Fall Break', 'seed'),
  ('2026-10-02', '2026-27', 'no_school', 'Fall Break', 'seed'),
  ('2026-10-05', '2026-27', 'regular', null, 'seed'),
  ('2026-10-06', '2026-27', 'odd', null, 'seed'),
  ('2026-10-07', '2026-27', 'even', null, 'seed'),
  ('2026-10-08', '2026-27', 'odd', null, 'seed'),
  ('2026-10-09', '2026-27', 'regular', 'HoCo Rally (''Rally Schedule'' per ST calendar); rally bell times NOT confirmed', 'seed'),
  ('2026-10-12', '2026-27', 'regular', null, 'seed'),
  ('2026-10-13', '2026-27', 'odd', null, 'seed'),
  ('2026-10-14', '2026-27', 'even', null, 'seed'),
  ('2026-10-15', '2026-27', 'odd', null, 'seed'),
  ('2026-10-16', '2026-27', 'even', null, 'seed'),
  ('2026-10-19', '2026-27', 'regular', null, 'seed'),
  ('2026-10-20', '2026-27', 'odd', null, 'seed'),
  ('2026-10-21', '2026-27', 'even', null, 'seed'),
  ('2026-10-22', '2026-27', 'odd', null, 'seed'),
  ('2026-10-23', '2026-27', 'even', null, 'seed'),
  ('2026-10-26', '2026-27', 'regular', null, 'seed'),
  ('2026-10-27', '2026-27', 'odd', null, 'seed'),
  ('2026-10-28', '2026-27', 'even', null, 'seed'),
  ('2026-10-29', '2026-27', 'odd', null, 'seed'),
  ('2026-10-30', '2026-27', 'regular', 'End of grading period 2 (Fri; would be even day; confirmed only as grading-period end)', 'seed'),
  ('2026-11-02', '2026-27', 'regular', null, 'seed'),
  ('2026-11-03', '2026-27', 'odd', null, 'seed'),
  ('2026-11-04', '2026-27', 'even', null, 'seed'),
  ('2026-11-05', '2026-27', 'odd', null, 'seed'),
  ('2026-11-06', '2026-27', 'even', null, 'seed'),
  ('2026-11-09', '2026-27', 'odd', 'Veterans Day week alternates odd/even (ST calendar); Monday is NOT all-periods this week', 'seed'),
  ('2026-11-10', '2026-27', 'even', 'Veterans Day week alternates odd/even (ST calendar); Monday is NOT all-periods this week', 'seed'),
  ('2026-11-11', '2026-27', 'no_school', 'Veterans Day', 'seed'),
  ('2026-11-12', '2026-27', 'odd', 'Veterans Day week alternates odd/even (ST calendar); Monday is NOT all-periods this week', 'seed'),
  ('2026-11-13', '2026-27', 'even', 'Veterans Day week alternates odd/even (ST calendar); Monday is NOT all-periods this week', 'seed'),
  ('2026-11-16', '2026-27', 'regular', null, 'seed'),
  ('2026-11-17', '2026-27', 'odd', null, 'seed'),
  ('2026-11-18', '2026-27', 'even', null, 'seed'),
  ('2026-11-19', '2026-27', 'odd', null, 'seed'),
  ('2026-11-20', '2026-27', 'even', null, 'seed'),
  ('2026-11-23', '2026-27', 'no_school', 'Thanksgiving Break', 'seed'),
  ('2026-11-24', '2026-27', 'no_school', 'Thanksgiving Break', 'seed'),
  ('2026-11-25', '2026-27', 'no_school', 'Thanksgiving Break', 'seed'),
  ('2026-11-26', '2026-27', 'no_school', 'Thanksgiving Break', 'seed'),
  ('2026-11-27', '2026-27', 'no_school', 'Thanksgiving Break', 'seed'),
  ('2026-11-30', '2026-27', 'regular', null, 'seed'),
  ('2026-12-01', '2026-27', 'odd', null, 'seed'),
  ('2026-12-02', '2026-27', 'even', null, 'seed'),
  ('2026-12-03', '2026-27', 'odd', null, 'seed'),
  ('2026-12-04', '2026-27', 'even', null, 'seed'),
  ('2026-12-07', '2026-27', 'regular', null, 'seed'),
  ('2026-12-08', '2026-27', 'odd', null, 'seed'),
  ('2026-12-09', '2026-27', 'even', null, 'seed'),
  ('2026-12-10', '2026-27', 'odd', null, 'seed'),
  ('2026-12-11', '2026-27', 'even', null, 'seed'),
  ('2026-12-14', '2026-27', 'odd', 'Semester finals week (ST calendar label)', 'seed'),
  ('2026-12-15', '2026-27', 'even', 'Semester 1 finals week (ST calendar label)', 'seed'),
  ('2026-12-16', '2026-27', 'minimum', 'S1 finals periods 1,2,7 (finals-day bell times NOT confirmed; day_type minimum is INFERRED)', 'seed'),
  ('2026-12-17', '2026-27', 'minimum', 'S1 finals periods 3,5 (bell times NOT confirmed)', 'seed'),
  ('2026-12-18', '2026-27', 'minimum', 'S1 finals periods 4,6; last day of semester 1 / grading period 3 (bell times NOT confirmed)', 'seed'),
  ('2026-12-21', '2026-27', 'no_school', 'Holiday Break', 'seed'),
  ('2026-12-22', '2026-27', 'no_school', 'Holiday Break', 'seed'),
  ('2026-12-23', '2026-27', 'no_school', 'Holiday Break', 'seed'),
  ('2026-12-24', '2026-27', 'no_school', 'Holiday Break', 'seed'),
  ('2026-12-25', '2026-27', 'no_school', 'Holiday Break', 'seed'),
  ('2026-12-28', '2026-27', 'no_school', 'Holiday Break', 'seed'),
  ('2026-12-29', '2026-27', 'no_school', 'Holiday Break', 'seed'),
  ('2026-12-30', '2026-27', 'no_school', 'Holiday Break', 'seed'),
  ('2026-12-31', '2026-27', 'no_school', 'Holiday Break', 'seed'),
  ('2027-01-01', '2026-27', 'no_school', 'Holiday Break', 'seed'),
  ('2027-01-04', '2026-27', 'regular', null, 'seed'),
  ('2027-01-05', '2026-27', 'odd', null, 'seed'),
  ('2027-01-06', '2026-27', 'even', null, 'seed'),
  ('2027-01-07', '2026-27', 'odd', null, 'seed'),
  ('2027-01-08', '2026-27', 'even', null, 'seed'),
  ('2027-01-11', '2026-27', 'regular', null, 'seed'),
  ('2027-01-12', '2026-27', 'odd', null, 'seed'),
  ('2027-01-13', '2026-27', 'even', null, 'seed'),
  ('2027-01-14', '2026-27', 'odd', null, 'seed'),
  ('2027-01-15', '2026-27', 'even', null, 'seed'),
  ('2027-01-18', '2026-27', 'no_school', 'MLK Day', 'seed'),
  ('2027-01-19', '2026-27', 'odd', 'MLK week alternates odd/even (ST calendar)', 'seed'),
  ('2027-01-20', '2026-27', 'even', 'MLK week alternates odd/even (ST calendar)', 'seed'),
  ('2027-01-21', '2026-27', 'odd', 'MLK week alternates odd/even (ST calendar)', 'seed'),
  ('2027-01-22', '2026-27', 'even', 'MLK week alternates odd/even (ST calendar)', 'seed'),
  ('2027-01-25', '2026-27', 'regular', null, 'seed'),
  ('2027-01-26', '2026-27', 'odd', null, 'seed'),
  ('2027-01-27', '2026-27', 'even', null, 'seed'),
  ('2027-01-28', '2026-27', 'odd', null, 'seed'),
  ('2027-01-29', '2026-27', 'even', null, 'seed'),
  ('2027-02-01', '2026-27', 'regular', null, 'seed'),
  ('2027-02-02', '2026-27', 'odd', null, 'seed'),
  ('2027-02-03', '2026-27', 'even', null, 'seed'),
  ('2027-02-04', '2026-27', 'odd', null, 'seed'),
  ('2027-02-05', '2026-27', 'even', null, 'seed'),
  ('2027-02-08', '2026-27', 'regular', null, 'seed'),
  ('2027-02-09', '2026-27', 'odd', null, 'seed'),
  ('2027-02-10', '2026-27', 'even', null, 'seed'),
  ('2027-02-11', '2026-27', 'odd', null, 'seed'),
  ('2027-02-12', '2026-27', 'regular', 'End of grading period 4', 'seed'),
  ('2027-02-15', '2026-27', 'no_school', 'Winter Break', 'seed'),
  ('2027-02-16', '2026-27', 'no_school', 'Winter Break', 'seed'),
  ('2027-02-17', '2026-27', 'no_school', 'Winter Break', 'seed'),
  ('2027-02-18', '2026-27', 'no_school', 'Winter Break', 'seed'),
  ('2027-02-19', '2026-27', 'no_school', 'Winter Break', 'seed'),
  ('2027-02-22', '2026-27', 'regular', null, 'seed'),
  ('2027-02-23', '2026-27', 'odd', null, 'seed'),
  ('2027-02-24', '2026-27', 'even', null, 'seed'),
  ('2027-02-25', '2026-27', 'odd', null, 'seed'),
  ('2027-02-26', '2026-27', 'even', null, 'seed'),
  ('2027-03-01', '2026-27', 'regular', null, 'seed'),
  ('2027-03-02', '2026-27', 'odd', null, 'seed'),
  ('2027-03-03', '2026-27', 'even', null, 'seed'),
  ('2027-03-04', '2026-27', 'odd', null, 'seed'),
  ('2027-03-05', '2026-27', 'even', null, 'seed'),
  ('2027-03-08', '2026-27', 'regular', null, 'seed'),
  ('2027-03-09', '2026-27', 'odd', null, 'seed'),
  ('2027-03-10', '2026-27', 'even', null, 'seed'),
  ('2027-03-11', '2026-27', 'odd', null, 'seed'),
  ('2027-03-12', '2026-27', 'even', null, 'seed'),
  ('2027-03-15', '2026-27', 'regular', null, 'seed'),
  ('2027-03-16', '2026-27', 'odd', null, 'seed'),
  ('2027-03-17', '2026-27', 'even', null, 'seed'),
  ('2027-03-18', '2026-27', 'odd', null, 'seed'),
  ('2027-03-19', '2026-27', 'even', null, 'seed'),
  ('2027-03-22', '2026-27', 'regular', null, 'seed'),
  ('2027-03-23', '2026-27', 'odd', null, 'seed'),
  ('2027-03-24', '2026-27', 'even', null, 'seed'),
  ('2027-03-25', '2026-27', 'odd', null, 'seed'),
  ('2027-03-26', '2026-27', 'even', null, 'seed'),
  ('2027-03-29', '2026-27', 'no_school', 'Cesar Chavez Day (observed) (ST calendar calls it Farm Workers Day)', 'seed'),
  ('2027-03-30', '2026-27', 'odd', 'Cesar Chavez week alternates odd/even (ST calendar)', 'seed'),
  ('2027-03-31', '2026-27', 'even', 'Cesar Chavez week alternates odd/even (ST calendar)', 'seed'),
  ('2027-04-01', '2026-27', 'odd', 'Cesar Chavez week alternates odd/even (ST calendar)', 'seed'),
  ('2027-04-02', '2026-27', 'even', 'Cesar Chavez week alternates odd/even (ST calendar); end of grading period 5', 'seed'),
  ('2027-04-05', '2026-27', 'no_school', 'Spring Break', 'seed'),
  ('2027-04-06', '2026-27', 'no_school', 'Spring Break', 'seed'),
  ('2027-04-07', '2026-27', 'no_school', 'Spring Break', 'seed'),
  ('2027-04-08', '2026-27', 'no_school', 'Spring Break', 'seed'),
  ('2027-04-09', '2026-27', 'no_school', 'Spring Break', 'seed'),
  ('2027-04-12', '2026-27', 'regular', 'CAASPP testing week begins (ST calendar, week of Apr 12); testing bell schedule NOT confirmed', 'seed'),
  ('2027-04-13', '2026-27', 'odd', null, 'seed'),
  ('2027-04-14', '2026-27', 'even', null, 'seed'),
  ('2027-04-15', '2026-27', 'odd', null, 'seed'),
  ('2027-04-16', '2026-27', 'even', null, 'seed'),
  ('2027-04-19', '2026-27', 'regular', null, 'seed'),
  ('2027-04-20', '2026-27', 'odd', null, 'seed'),
  ('2027-04-21', '2026-27', 'even', null, 'seed'),
  ('2027-04-22', '2026-27', 'odd', null, 'seed'),
  ('2027-04-23', '2026-27', 'even', null, 'seed'),
  ('2027-04-26', '2026-27', 'regular', null, 'seed'),
  ('2027-04-27', '2026-27', 'odd', null, 'seed'),
  ('2027-04-28', '2026-27', 'even', null, 'seed'),
  ('2027-04-29', '2026-27', 'odd', null, 'seed'),
  ('2027-04-30', '2026-27', 'no_school', 'Mental Health Awareness Day', 'seed'),
  ('2027-05-03', '2026-27', 'regular', 'AP testing week 1 (May 3-7); regular bell schedule presumed', 'seed'),
  ('2027-05-04', '2026-27', 'odd', null, 'seed'),
  ('2027-05-05', '2026-27', 'even', null, 'seed'),
  ('2027-05-06', '2026-27', 'odd', null, 'seed'),
  ('2027-05-07', '2026-27', 'even', null, 'seed'),
  ('2027-05-10', '2026-27', 'regular', 'AP testing week 2 (May 10-14); regular bell schedule presumed', 'seed'),
  ('2027-05-11', '2026-27', 'odd', null, 'seed'),
  ('2027-05-12', '2026-27', 'even', null, 'seed'),
  ('2027-05-13', '2026-27', 'odd', null, 'seed'),
  ('2027-05-14', '2026-27', 'even', null, 'seed'),
  ('2027-05-17', '2026-27', 'regular', null, 'seed'),
  ('2027-05-18', '2026-27', 'odd', null, 'seed'),
  ('2027-05-19', '2026-27', 'even', null, 'seed'),
  ('2027-05-20', '2026-27', 'odd', null, 'seed'),
  ('2027-05-21', '2026-27', 'even', null, 'seed'),
  ('2027-05-24', '2026-27', 'regular', null, 'seed'),
  ('2027-05-25', '2026-27', 'odd', null, 'seed'),
  ('2027-05-26', '2026-27', 'even', null, 'seed'),
  ('2027-05-27', '2026-27', 'odd', null, 'seed'),
  ('2027-05-28', '2026-27', 'even', null, 'seed'),
  ('2027-05-31', '2026-27', 'no_school', 'Memorial Day', 'seed'),
  ('2027-06-01', '2026-27', 'minimum', 'S2 finals periods 1,2,7 (bell times NOT confirmed; minimum INFERRED)', 'seed'),
  ('2027-06-02', '2026-27', 'minimum', 'S2 finals periods 3,5 (bell times NOT confirmed)', 'seed'),
  ('2027-06-03', '2026-27', 'minimum', 'LAST DAY. S2 finals periods 4,6; end of grading period 6; STHS graduation that evening (bell times NOT confirmed)', 'seed')
-- END GENERATED school_days seed
on conflict (day) do nothing;
