-- Registration now collects more than a grade: student ID, ASB period, and
-- officer seat (class officer for their own grade, or exec board). All four
-- live on public.students next to grade_level — same "directory row, keyed
-- by email" pattern from 0003_triage_and_standings.sql.
--
-- Also adds triage_snoozes: the "remind me later" swipe defers a triage card
-- (any kind) without touching whatever it's actually asking about — see
-- src/lib/data/mock.ts's Store.triageSnoozedUntil for the in-memory twin.

alter table public.students
  add column if not exists student_id text,
  add column if not exists asb_period text,
  add column if not exists officer_scope text not null default 'none'
    check (officer_scope in ('none', 'class', 'exec_board')),
  add column if not exists officer_role text
    check (officer_role in ('president', 'vice_president', 'secretary', 'publicist', 'treasurer', 'event_coordinator'));

-- officer_role must be null exactly when officer_scope is 'none' — mirrors
-- the same invariant mock.ts's setStudentProfile enforces in application code.
do $$
begin
  alter table public.students
    add constraint students_officer_role_matches_scope
    check ((officer_scope = 'none') = (officer_role is null));
exception
  when duplicate_object then null;
end $$;

create table if not exists public.triage_snoozes (
  card_id  text primary key,
  until    timestamptz not null
);

grant all on public.triage_snoozes to service_role;
alter table public.triage_snoozes enable row level security;
