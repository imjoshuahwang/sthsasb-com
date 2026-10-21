-- School email proof (#102): new staff accounts wait for admin approval.
-- Only widens the status check; the column default stays 'active', so every
-- existing account (staff included) is grandfathered as active.
alter table public.accounts drop constraint if exists accounts_status_check;
alter table public.accounts
  add constraint accounts_status_check check (status in ('active', 'deactivated', 'deleted', 'pending'));
