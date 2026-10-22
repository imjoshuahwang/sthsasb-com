-- Signup slots (#146/#154, epic #139): the capacity guarantee lives in the database.
-- opportunities.confirmed_count + CHECK, signups slot/seq/shift_range/overlap_exempt/
-- promoted_at/client_request_id/cancelled_at, the counter trigger, and an EXCLUDE
-- constraint so one student can never hold two overlapping active signups.
-- Idempotent, one transaction. Applied by hand; never run against production without Josh.
--
-- Rollback (manual, in order):
--   alter table public.signups drop constraint if exists signups_no_overlap_excl,
--     drop constraint if exists signups_attended_confirmed_check;
--   drop trigger if exists signups_maintain_confirmed_count on public.signups;
--   drop trigger if exists signups_set_shift_range on public.signups;
--   drop trigger if exists opportunities_sync_signup_ranges on public.opportunities;
--   drop trigger if exists opportunities_capacity_floor on public.opportunities;
--   alter table public.opportunities drop constraint if exists opportunities_confirmed_count_check;
--   (columns can stay: additive.)
begin;

create extension if not exists btree_gist;

-- opportunities ---------------------------------------------------------------
alter table public.opportunities add column if not exists confirmed_count integer not null default 0;
alter table public.opportunities add column if not exists archived_at timestamptz;
alter table public.opportunities add column if not exists eligible_grades smallint[];
alter table public.opportunities add column if not exists shift_range tstzrange
  generated always as (tstzrange(starts_at, greatest(starts_at, ends_at), '[)')) stored;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'opportunities_eligible_grades_check' and conrelid = 'public.opportunities'::regclass) then
    alter table public.opportunities add constraint opportunities_eligible_grades_check
      check (eligible_grades is null or (eligible_grades <@ '{9,10,11,12}'::smallint[] and cardinality(eligible_grades) > 0));
  end if;
end $$;

-- signups ---------------------------------------------------------------------
alter table public.signups add column if not exists slot text not null default 'confirmed';
alter table public.signups add column if not exists shift_range tstzrange;
alter table public.signups add column if not exists overlap_exempt boolean not null default false;
alter table public.signups add column if not exists promoted_at timestamptz;
alter table public.signups add column if not exists client_request_id uuid;
alter table public.signups add column if not exists cancelled_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'signups_slot_check' and conrelid = 'public.signups'::regclass) then
    alter table public.signups add constraint signups_slot_check check (slot in ('confirmed', 'waitlist'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'signups_client_request_id_key' and conrelid = 'public.signups'::regclass) then
    alter table public.signups add constraint signups_client_request_id_key unique (client_request_id);
  end if;
end $$;

-- seq: waitlist order = lock order, not clock order. Backfilled by (created_at, id),
-- then converted to an identity column that continues after the backfill.
do $$
declare v_next bigint;
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.signups'::regclass and attname = 'seq' and not attisdropped) then
    alter table public.signups add column seq bigint;
    update public.signups s set seq = r.n
      from (select id, row_number() over (order by created_at, id) as n from public.signups) r where r.id = s.id;
    alter table public.signups alter column seq set not null;
    select coalesce(max(seq), 0) + 1 into v_next from public.signups;
    execute format('alter table public.signups alter column seq add generated always as identity (start with %s)', v_next);
  end if;
end $$;

-- shift_range copy (BEFORE INSERT) and sync (AFTER UPDATE OF starts_at, ends_at).
create or replace function public.signups_set_shift_range() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  select o.shift_range into new.shift_range from public.opportunities o where o.id = new.opportunity_id;
  return new;
end $$;

create or replace function public.opportunities_sync_signup_ranges() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if new.shift_range is distinct from old.shift_range then
    update public.signups set shift_range = new.shift_range where opportunity_id = new.id;
  end if;
  return null;
end $$;

drop trigger if exists signups_set_shift_range on public.signups;
create trigger signups_set_shift_range before insert on public.signups
  for each row execute function public.signups_set_shift_range();
drop trigger if exists opportunities_sync_signup_ranges on public.opportunities;
create trigger opportunities_sync_signup_ranges after update of starts_at, ends_at on public.opportunities
  for each row execute function public.opportunities_sync_signup_ranges();

update public.signups s set shift_range = o.shift_range
  from public.opportunities o where o.id = s.opportunity_id and s.shift_range is null;
alter table public.signups alter column shift_range set not null;

-- Backfill slot with the same order as core slotSignups (active rows by created_at):
-- the first `capacity` stay confirmed, the rest become waitlist, so nobody's visible
-- status changes. Only runs while no counter has been established yet.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'opportunities_confirmed_count_check' and conrelid = 'public.opportunities'::regclass) then
    update public.signups s set slot = case when r.n <= r.capacity then 'confirmed' else 'waitlist' end
      from (select x.id, x.n, o.capacity
            from (select id, opportunity_id, row_number() over (partition by opportunity_id order by created_at, id) n
                  from public.signups where state = 'active') x
            join public.opportunities o on o.id = x.opportunity_id) r
      where r.id = s.id;
    update public.opportunities o set confirmed_count = coalesce(
      (select count(*) from public.signups s where s.opportunity_id = o.id and s.state = 'active' and s.slot = 'confirmed'), 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'opportunities_confirmed_count_check' and conrelid = 'public.opportunities'::regclass) then
    alter table public.opportunities add constraint opportunities_confirmed_count_check
      check (confirmed_count between 0 and capacity);
  end if;
end $$;

-- Counter trigger: even a raw insert by a future bug cannot overfill a shift.
create or replace function public.signups_maintain_confirmed_count() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
declare v_old integer := 0; v_new integer := 0;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.state = 'active' and old.slot = 'confirmed' then v_old := 1; end if;
  if tg_op in ('INSERT', 'UPDATE') and new.state = 'active' and new.slot = 'confirmed' then v_new := 1; end if;
  if v_new - v_old <> 0 then
    update public.opportunities set confirmed_count = confirmed_count + (v_new - v_old)
      where id = case when tg_op = 'DELETE' then old.opportunity_id else new.opportunity_id end;
  end if;
  return null;
end $$;
drop trigger if exists signups_maintain_confirmed_count on public.signups;
create trigger signups_maintain_confirmed_count after insert or update of state, slot or delete on public.signups
  for each row execute function public.signups_maintain_confirmed_count();

-- Staff lowering capacity below confirmed is refused, never an auto-demote.
create or replace function public.opportunities_capacity_floor() returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if new.capacity < new.confirmed_count then
    raise exception '% people are confirmed. Remove someone before lowering the spots to %.', new.confirmed_count, new.capacity
      using errcode = 'GZ006', detail = 'capacity_below_confirmed';
  end if;
  return new;
end $$;
drop trigger if exists opportunities_capacity_floor on public.opportunities;
create trigger opportunities_capacity_floor before update of capacity on public.opportunities
  for each row execute function public.opportunities_capacity_floor();

-- Assert helper: number of shifts whose counter disagrees with a recount (0 = healthy).
create or replace function public.check_confirmed_counts() returns integer
language sql stable security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
  select count(*)::integer from public.opportunities o
  where o.confirmed_count <> (select count(*) from public.signups s where s.opportunity_id = o.id and s.state = 'active' and s.slot = 'confirmed')
$$;

-- Attendance CHECK: waitlisted or cancelled rows cannot carry attendance.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'signups_attended_confirmed_check' and conrelid = 'public.signups'::regclass) then
    alter table public.signups add constraint signups_attended_confirmed_check
      check (attended is null or (state = 'active' and slot = 'confirmed')) not valid;
    update public.signups set attended = null where attended is not null and not (state = 'active' and slot = 'confirmed');
    alter table public.signups validate constraint signups_attended_confirmed_check;
  end if;
end $$;

-- Overlap: mark legacy overlapping active rows exempt, then add the EXCLUDE
-- (exclusion constraints cannot be NOT VALID). Back-to-back '[)' ranges coexist.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'signups_no_overlap_excl' and conrelid = 'public.signups'::regclass) then
    update public.signups s set overlap_exempt = true
     where s.state = 'active' and exists (
       select 1 from public.signups t
       where t.student_email = s.student_email and t.state = 'active' and t.id <> s.id and t.shift_range && s.shift_range);
    alter table public.signups add constraint signups_no_overlap_excl
      exclude using gist (student_email with =, shift_range with &&) where (state = 'active' and not overlap_exempt);
  end if;
end $$;

create index if not exists signups_opportunity_slot_seq_idx
  on public.signups (opportunity_id, slot, seq) where state = 'active';
create index if not exists opportunities_status_starts_board_idx
  on public.opportunities (status, starts_at) where archived_at is null;

revoke all on function public.signups_set_shift_range(), public.opportunities_sync_signup_ranges(),
  public.signups_maintain_confirmed_count(), public.opportunities_capacity_floor(),
  public.check_confirmed_counts() from public, anon, authenticated;
grant execute on function public.check_confirmed_counts() to service_role;

commit;
