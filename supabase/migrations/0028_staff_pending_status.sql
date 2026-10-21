-- School email proof (#102): new staff accounts wait for admin approval.
-- Only widens the status check; the column default stays 'active', so every
-- existing account (staff included) is grandfathered as active.
alter table public.accounts drop constraint if exists accounts_status_check;
alter table public.accounts
  add constraint accounts_status_check check (status in ('active', 'deactivated', 'deleted', 'pending'));

-- Pre-account roster IDs. students.email has an FK to accounts.email
-- (0022), so a roster person cannot have a students row before registering;
-- matchRoster reads this table instead. Additive only, server-side only.
create table if not exists public.roster (
  email      text primary key,
  student_id text not null,
  created_at timestamptz not null default now()
);
alter table public.roster enable row level security;
revoke all on public.roster from public, anon, authenticated;
grant select, insert, update, delete on public.roster to service_role;
