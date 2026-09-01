-- Wave 1: the parent-event -> dated-shift model.
--
-- Until now `public.opportunities` was doing two jobs at once. It was the
-- thing Mr. Pham plans ("Homecoming setup") AND the thing a student signs up
-- for ("Homecoming setup, Tuesday 3-5pm"). That conflation is why the app has
-- no recurring events: a repeat would have had to duplicate the plan, and
-- editing "the event" and editing "Tuesday" were the same write. This
-- migration splits the plan out into `public.opportunity_events` and the
-- repeat rule into `public.opportunity_series`, and leaves the existing table
-- as what it always physically was — one dated shift occurrence.
--
-- The hard constraint on this migration is that `opportunities.id` is the
-- signup target. `signups.opportunity_id` references it `on delete cascade`,
-- `hours_entries.opportunity_id` references it `on delete set null`, and every
-- student's live link, every Gatsby API payload, and every audit row already
-- carries that id. So nothing here renames, retypes, or drops a single
-- existing column, id, or foreign key. The whole change is additive: three new
-- nullable-then-backfilled columns on `opportunities`, two new tables beside
-- it, and indexes.
--
-- Backfill strategy, and why it is safe. Every pre-existing opportunity was
-- somebody's whole event, so each one becomes a single-shift event of its own
-- — a one-to-one wrap, never a merge, so no two historical opportunities get
-- accidentally welded into one plan. The parent event REUSES the
-- opportunity's own uuid as its primary key. That is not a cosmetic choice:
-- it makes the backfill two independently ordered, individually re-runnable
-- statements with no mapping table and no data-modifying-CTE visibility
-- question — the event id is already known before the insert runs, so the
-- `update` cannot mis-pair a row. The two id spaces are separate tables and
-- both are uuids, so a shared value collides with nothing, and every event
-- minted after this migration gets a fresh `gen_random_uuid()`.
--
-- `event_id` is only made `not null` after a guard proves zero rows are still
-- unassigned. If that guard fires it raises, so the constraint is never applied
-- to data that cannot satisfy it.
--
-- To be precise about what that does and does not promise: this file is NOT
-- wrapped in an explicit transaction, and no migration in this project is. If
-- you paste it into the Supabase SQL editor it runs as one implicit
-- transaction and a raise rolls the whole thing back; if you run it statement
-- by statement, a raise stops it partway. Neither case is dangerous here,
-- because every statement above is idempotent (`if not exists`, `on conflict
-- do nothing`, `where ... is null`) — re-running the file after a partial
-- application simply finishes the job. Do not read the guard as a transaction
-- guarantee; read it as "the NOT NULL is never applied to unparented data".
--
-- `bonus_hours` is an ADDITIVE amount, not a replacement rate: attendance
-- awards `hours_value + bonus_hours`. It is `not null default 0`, which means
-- Postgres backfills every existing row to 0 by itself and no historical
-- award changes value.
--
-- Idempotent throughout: `create table if not exists`, `add column if not
-- exists`, `create index if not exists`, `on conflict do nothing`, `where ...
-- is null` backfills, and catalog-guarded constraint adds. Re-running this
-- file is a no-op.
--
-- Note on `opportunities.category`: it arrived in 0003, not 0001 (0008 only
-- added the same idea to club_submissions), so it is present and `not null
-- default ''` by the time this runs. The new events table mirrors that
-- free-text-with-empty-default shape rather than inventing an enum.

-- 1. The plan --------------------------------------------------------------

create table if not exists public.opportunity_events (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  -- The "what this is and why it matters" paragraph shown once at the top of
  -- the event, distinct from a per-shift description.
  welcome_message   text not null default '',
  -- Free text, same contract as opportunities.category (0003).
  category          text not null default '',
  -- Prefilled into every new shift; Room 803 is the ASB room.
  default_location  text not null default 'Room 803',
  color             text not null default '#a8571a',
  created_by        text not null,
  created_at        timestamptz not null default now()
);

create index if not exists opportunity_events_category_idx
  on public.opportunity_events (category);
create index if not exists opportunity_events_created_at_idx
  on public.opportunity_events (created_at desc);

-- 2. The repeat rule --------------------------------------------------------
--
-- One row is one "every Tuesday until June" rule plus the shift template it
-- stamps out. The template lives here rather than being re-read off the first
-- occurrence so that "change all occurrences" is one write, and so a date
-- added later is generated from the same source as the original dates.
--
-- `schedule` is jsonb because the four schedule kinds have genuinely different
-- fields (a weekly rule has weekdays, a monthly one has an ordinal) and four
-- mutually-exclusive nullable column sets would be a worse lie than one
-- document. The authority on its shape is the Zod union in
-- src/lib/opportunities/schedule.ts; the checks below are only the coarse
-- guardrails a database can enforce cheaply — kind is known, an end date
-- exists for the three ranged kinds, and manual dates are a non-empty array.

create table if not exists public.opportunity_series (
  id                uuid primary key default gen_random_uuid(),
  event_id          uuid not null references public.opportunity_events (id) on delete cascade,
  title             text not null,
  description       text not null default '',
  location          text not null default 'Room 803',
  -- Wall-clock time of day at the school (America/Los_Angeles), "HH:MM". Not a
  -- timestamptz: a 3pm shift is at 3pm on both sides of a DST change, and an
  -- instant cannot express that without re-deriving it per occurrence.
  start_time        text not null,
  duration_minutes  integer not null default 120,
  capacity          integer not null default 0,
  hours_value       numeric(6,2) not null default 2,
  bonus_hours       numeric(6,2) not null default 0,
  schedule          jsonb not null,
  created_by        text not null,
  created_at        timestamptz not null default now(),
  constraint opportunity_series_start_time_check
    check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  constraint opportunity_series_duration_check
    check (duration_minutes between 1 and 1440),
  constraint opportunity_series_capacity_check check (capacity >= 0),
  constraint opportunity_series_hours_value_check check (hours_value >= 0),
  constraint opportunity_series_bonus_hours_check check (bonus_hours >= 0),
  constraint opportunity_series_schedule_shape_check check (
    jsonb_typeof(schedule) = 'object'
    and schedule ->> 'kind' in ('dates', 'daily', 'weekly', 'monthly')
    and (
      schedule ->> 'kind' <> 'dates'
      or (jsonb_typeof(schedule -> 'dates') = 'array'
          and jsonb_array_length(schedule -> 'dates') > 0)
    )
    and (
      schedule ->> 'kind' = 'dates'
      or (schedule ->> 'startsOn' is not null and schedule ->> 'endsOn' is not null)
    )
  )
);

create index if not exists opportunity_series_event_id_idx
  on public.opportunity_series (event_id, created_at);

-- 3. The dated shift gains its parentage ------------------------------------
--
-- Nullable at first so the column can exist before the backfill has run.
-- `on delete cascade` from the event mirrors what deleting an event means:
-- the shifts go with it (and signups already cascade from the shifts).
-- `series_id` is `on delete set null` instead — deleting a repeat rule must
-- not delete the dates students already signed up for; those occurrences
-- simply become standalone shifts.

alter table public.opportunities
  add column if not exists event_id uuid
    references public.opportunity_events (id) on delete cascade;

alter table public.opportunities
  add column if not exists series_id uuid
    references public.opportunity_series (id) on delete set null;

alter table public.opportunities
  add column if not exists bonus_hours numeric(6,2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'opportunities_bonus_hours_check'
  ) then
    alter table public.opportunities
      add constraint opportunities_bonus_hours_check check (bonus_hours >= 0);
  end if;
end
$$;

-- Belt and braces for a pre-existing column that somehow arrived nullable:
-- default 0 only applies to rows inserted without a value.
update public.opportunities set bonus_hours = 0 where bonus_hours is null;

-- 4. Backfill: one parent event per existing opportunity ---------------------

insert into public.opportunity_events (
  id, name, welcome_message, category, default_location, color, created_by, created_at
)
select
  o.id,
  o.title,
  o.description,
  o.category,
  case when coalesce(o.location, '') = '' then 'Room 803' else o.location end,
  o.color,
  o.created_by,
  o.created_at
from public.opportunities o
where o.event_id is null
on conflict (id) do nothing;

update public.opportunities o
   set event_id = o.id
 where o.event_id is null;

-- 5. Prove the backfill, then lock the column down --------------------------

do $$
declare
  unparented bigint;
begin
  select count(*) into unparented from public.opportunities where event_id is null;

  if unparented > 0 then
    raise exception
      'Refusing to set opportunities.event_id NOT NULL: % row(s) still have no parent event. The backfill above should have covered every row; investigate before re-running.',
      unparented;
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'opportunities'
       and column_name = 'event_id'
       and is_nullable = 'YES'
  ) then
    alter table public.opportunities alter column event_id set not null;
  end if;
end
$$;

-- 6. Read paths -------------------------------------------------------------
--
-- Both new indexes are composite on starts_at because every read of an event's
-- or a series' shifts is chronological — the planner timeline, the student
-- event page, and the "this and future" scope all ask for "this parent's
-- shifts, in order" and would otherwise sort in memory after the index scan.
-- The series index is partial: only occurrences generated by a rule have a
-- series_id, and one-off shifts (including every backfilled legacy row) should
-- not pay for entries they will never be looked up by.
--
-- opportunities_starts_at_idx from 0001 already covers the plain start-time
-- reads (the board's upcoming list) and is deliberately left alone.

create index if not exists opportunities_event_id_starts_at_idx
  on public.opportunities (event_id, starts_at);

create index if not exists opportunities_series_id_starts_at_idx
  on public.opportunities (series_id, starts_at)
  where series_id is not null;
