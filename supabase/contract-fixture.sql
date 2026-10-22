-- LOCAL THROWAWAY ONLY. Applied by scripts/run-contract-db-test.mjs after
-- `supabase db reset`, never as a migration, never against prod.
-- The backend contract builds students by email with no roster row (the mock
-- has no foreign keys), but migration 0030 ties students and their records to
-- public.roster. This gives every such email a BF- backfill roster row on first
-- use (the same shape 0030 backfills) so the contract can run unchanged.
-- Roster-only cases (upsertRosterBatch, importRoster) use their own emails and
-- never touch these tables, so they still see the real rules.
create or replace function public.contract_fixture_roster() returns trigger
language plpgsql as $$
declare e text;
begin
  e := lower(coalesce(to_jsonb(new) ->> 'student_email', to_jsonb(new) ->> 'email'));
  insert into public.roster (email, student_id, first_name, last_name, active, source)
  values (e, 'BF-' || md5(e), split_part(e, '@', 1), '-', true, 'backfill')
  on conflict (email) do nothing;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['students', 'signups', 'hours_requests', 'hours_entries', 'student_messages'] loop
    execute format('create trigger contract_fixture_roster before insert on public.%I
      for each row execute function public.contract_fixture_roster()', t);
  end loop;
end $$;
