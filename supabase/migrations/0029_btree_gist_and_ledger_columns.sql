-- Ledger foundation (#158, epic #139): batches, soft-void columns, request link.
-- Additive and idempotent: safe to apply twice. Applied by hand; never run
-- against production without Josh.
--
-- APPLY WITH 0033 IN ONE SESSION. This replaces the signup unique index with a
-- voided-aware partial one; the 0023 attendance RPC's ON CONFLICT (signup_id)
-- target only matches it once 0033 redefines that RPC. Run 0029 then 0033.
--
-- Rollback (manual, in order):
--   drop index if exists public.hours_entries_signup_id_live_unique_idx;
--   create unique index if not exists hours_entries_signup_id_unique_idx
--     on public.hours_entries (signup_id) where signup_id is not null;
--   drop index if exists public.hours_entries_request_id_live_unique_idx,
--     public.hours_entries_batch_id_idx, public.hours_entries_student_live_hours_idx;
--   alter table public.hours_entries drop constraint if exists hours_entries_hours_nonzero_check,
--     drop constraint if exists hours_entries_voided_pair_check,
--     drop constraint if exists hours_entries_batch_id_fkey,
--     drop constraint if exists hours_entries_request_id_fkey,
--     drop column if exists batch_id, drop column if exists voided_at,
--     drop column if exists voided_by, drop column if exists void_reason,
--     drop column if exists request_id;
--   drop table if exists public.hours_batches;
--   (btree_gist is left installed; it is harmless.)
begin;

create extension if not exists btree_gist;

create table if not exists public.hours_batches (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('bulk_adjust', 'attendance_bulk', 'csv_import', 'request_approve')),
  actor       text not null,
  note        text,
  entry_count int not null default 0,
  created_at  timestamptz not null default now(),
  undone_at   timestamptz,
  undone_by   text,
  check ((undone_at is null) = (undone_by is null))
);
alter table public.hours_batches enable row level security;
revoke all on public.hours_batches from public, anon, authenticated;
grant select, insert, update, delete on public.hours_batches to service_role;

alter table public.hours_entries add column if not exists batch_id uuid;
alter table public.hours_entries add column if not exists voided_at timestamptz;
alter table public.hours_entries add column if not exists voided_by text;
alter table public.hours_entries add column if not exists void_reason text;
alter table public.hours_entries add column if not exists request_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hours_entries_batch_id_fkey' and conrelid = 'public.hours_entries'::regclass) then
    alter table public.hours_entries
      add constraint hours_entries_batch_id_fkey foreign key (batch_id) references public.hours_batches (id) on delete restrict;
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hours_entries_request_id_fkey' and conrelid = 'public.hours_entries'::regclass) then
    alter table public.hours_entries
      add constraint hours_entries_request_id_fkey foreign key (request_id) references public.hours_requests (id) on delete restrict;
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hours_entries_voided_pair_check' and conrelid = 'public.hours_entries'::regclass) then
    alter table public.hours_entries
      add constraint hours_entries_voided_pair_check check ((voided_at is null) = (voided_by is null));
  end if;
end $$;

-- NOT VALID: new writes are checked, existing rows are not scanned.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hours_entries_hours_nonzero_check' and conrelid = 'public.hours_entries'::regclass) then
    alter table public.hours_entries
      add constraint hours_entries_hours_nonzero_check check (hours <> 0) not valid;
  end if;
end $$;

-- A voided award no longer blocks a fresh one for the same signup.
create unique index if not exists hours_entries_signup_id_live_unique_idx
  on public.hours_entries (signup_id)
  where signup_id is not null and voided_at is null;
drop index if exists public.hours_entries_signup_id_unique_idx;

create unique index if not exists hours_entries_request_id_live_unique_idx
  on public.hours_entries (request_id)
  where request_id is not null and voided_at is null;
create index if not exists hours_entries_batch_id_idx
  on public.hours_entries (batch_id) where batch_id is not null;
create index if not exists hours_entries_student_live_hours_idx
  on public.hours_entries (student_email) include (hours) where voided_at is null;

commit;
