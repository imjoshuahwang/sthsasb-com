-- LOCAL THROWAWAY ONLY. Applied by scripts/run-contract-db-test.mjs after
-- `supabase db reset`, never as a migration, never against prod.
-- The backend contract builds students by email with no account (the mock has
-- no foreign keys), but migration 0022 ties students and their records to
-- accounts. This gives every such email a placeholder account on first use so
-- the contract can run unchanged. Account-only cases (duplicates, unknown
-- email rejected) never touch these tables, so they still see the real rules.
create or replace function public.contract_fixture_account() returns trigger
language plpgsql as $$
declare e text;
begin
  e := lower(case when tg_table_name = 'students' then new.email else new.student_email end);
  insert into public.accounts (email, name, password_hash)
  values (e, split_part(e, '@', 1), 'contract-fixture') on conflict (email) do nothing;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['students', 'signups', 'hours_requests', 'hours_entries', 'student_messages'] loop
    execute format('create trigger contract_fixture_account before insert on public.%I
      for each row execute function public.contract_fixture_account()', t);
  end loop;
end $$;
