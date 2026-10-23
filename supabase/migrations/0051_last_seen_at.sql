-- 0048: "Since you were last here" stamp (#197, epic #139). Idempotent, one transaction.
-- roster.last_seen_at is written by the server only (service_role), at most once per session
-- start or on an explicit dismiss (guard lives in src/lib/data/core/recap.ts). Null = first
-- ever visit, which shows no recap. roster already has RLS on and table grants to service_role
-- only (0030), so a new column needs no new grant or policy.
-- Rollback: alter table public.roster drop column last_seen_at;
begin;
alter table public.roster add column if not exists last_seen_at timestamptz;
commit;
