-- Disposable local-Supabase proof for migration 0054 (#254). Run by hand after applying 0054 (postgres role).
-- Synthetic data only; the single DO block is one transaction and cleans up after itself.
-- Proves: the email move carries every child table and the hours total, a forced
-- failure after the accounts update rolls the whole move back (atomic), and
-- taken / missing raise GZ013 / GZ009.
create or replace function public.zz_proof_fail() returns trigger language plpgsql as $$
begin raise exception 'forced failure' using errcode = 'GZ099'; end $$;

do $$
declare
  a text := 'email-proof-a-' || gen_random_uuid()::text || '@example.invalid';
  b text := 'email-proof-b-' || gen_random_uuid()::text || '@example.invalid';
  c text := 'email-proof-c-' || gen_random_uuid()::text || '@example.invalid';
  n int; t numeric; hit boolean;
begin
  insert into public.roster (email, student_id, first_name, last_name, grade_level, active)
  values (a, '9' || lpad((random() * 99999999)::int::text, 8, '0'), 'Email', 'Proof', 10, true);
  insert into public.accounts (email, name, password_hash) values (a, 'Email Proof', 'x');
  perform public.upsert_student_profile(a, 'Email Proof', '{"grade_level": 10}'::jsonb);
  insert into public.hours_entries (student_email, student_name, hours, source, created_by) values (a, 'Email Proof', 2.5, 'admin_manual', 'proof');
  insert into public.student_messages (student_email, body, author) values (a, 'hi', 'proof');
  insert into public.hours_requests (student_email, student_name, hours, justification) values (a, 'Email Proof', 1, 'proof');

  -- Missing source and taken target raise their codes.
  hit := false;
  begin perform public.change_account_email('nobody-' || a, b, 'proof'); exception when sqlstate 'GZ009' then hit := true; end;
  if not hit then raise exception 'missing account not rejected'; end if;
  insert into public.accounts (email, name, password_hash) values (c, 'Taken', 'x');
  hit := false;
  begin perform public.change_account_email(a, c, 'proof'); exception when sqlstate 'GZ013' then hit := true; end;
  if not hit then raise exception 'taken email not rejected'; end if;

  -- Atomic: the accounts update runs first, then the roster update (and its cascade)
  -- hits a forced failure. Nothing may have moved.
  create trigger proof_fail_trg before update on public.roster for each row execute function public.zz_proof_fail();
  hit := false;
  begin perform public.change_account_email(a, b, 'proof'); exception when sqlstate 'GZ099' then hit := true; end;
  drop trigger proof_fail_trg on public.roster;
  if not hit then raise exception 'forced failure did not fire'; end if;
  select count(*) into n from public.accounts where email = a;
  if n <> 1 then raise exception 'rollback failed: account moved'; end if;
  select count(*) into n from public.accounts where email = b;
  if n <> 0 then raise exception 'rollback failed: new account row exists'; end if;
  select count(*) into n from public.hours_entries where student_email = a;
  if n <> 1 then raise exception 'rollback failed: hours moved'; end if;

  -- Happy path: everything moves and the total survives.
  perform public.change_account_email(a, b, 'proof');
  select count(*) into n from (
    select 1 from public.accounts where email = a
    union all select 1 from public.roster where email = a
    union all select 1 from public.students where email = a
    union all select 1 from public.hours_entries where student_email = a
    union all select 1 from public.student_messages where student_email = a
    union all select 1 from public.hours_requests where student_email = a) left_behind;
  if n <> 0 then raise exception '% rows left on the old email', n; end if;
  select count(*) into n from (
    select 1 from public.accounts where email = b
    union all select 1 from public.roster where email = b
    union all select 1 from public.students where email = b
    union all select 1 from public.hours_entries where student_email = b
    union all select 1 from public.student_messages where student_email = b
    union all select 1 from public.hours_requests where student_email = b) moved;
  if n <> 6 then raise exception 'expected 6 rows on the new email, found %', n; end if;
  select coalesce(sum(hours), 0) into t from public.hours_entries where student_email = b and voided_at is null;
  if t <> 2.5 then raise exception 'hours total changed: %', t; end if;
  select count(*) into n from public.audit_log where action = 'account.email_change' and entity_id = b;
  if n <> 1 then raise exception 'email_change audit row missing'; end if;

  -- Profile RPC: absent keys keep stored values; p_if_rostered skips non-roster emails.
  perform public.upsert_student_profile(b, 'Email Proof', '{"asb_period": "P4"}'::jsonb);
  select count(*) into n from public.students where email = b and grade_level = 10 and asb_period = 'P4';
  if n <> 1 then raise exception 'partial profile upsert wrong'; end if;
  perform public.upsert_student_profile('ghost-' || b, 'Ghost', '{}'::jsonb, true);
  select count(*) into n from public.students where email = 'ghost-' || b;
  if n <> 0 then raise exception 'non-roster email was written'; end if;

  -- Cleanup (the purge flag lets ledger and audit rows go).
  perform set_config('gatsby.purge', 'on', true);
  delete from public.student_messages where student_email = b;
  delete from public.hours_requests where student_email = b;
  delete from public.hours_entries where student_email = b;
  delete from public.students where email = b;
  delete from public.accounts where email in (b, c);
  delete from public.roster where email = b;
  delete from public.audit_log where entity_id in (a, b, c) or actor = 'proof';
  raise notice 'account email proof passed';
end
$$;
drop function public.zz_proof_fail();
