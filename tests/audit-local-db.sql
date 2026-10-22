-- Disposable local-Supabase proof for migration 0038. Run by hand after applying 0038 (postgres role).
-- Synthetic data only; the single DO block is one transaction and cleans up after itself.
do $$
declare
  e text := 'audit-proof-' || gen_random_uuid()::text || '@example.invalid';
  e2 text := 'audit-proof-b-' || gen_random_uuid()::text || '@example.invalid';
  n int; r record; hit boolean;
begin
  -- audit_log is append-only: UPDATE, DELETE and TRUNCATE raise GZ020.
  insert into public.audit_log (actor, action, entity, entity_id, detail) values ('audit-proof', 'proof.seed', 'proof', 'proof-1', 'seed');
  hit := false;
  begin update public.audit_log set detail = 'x' where actor = 'audit-proof'; exception when sqlstate 'GZ020' then hit := true; end;
  if not hit then raise exception 'UPDATE on audit_log not blocked'; end if;
  hit := false;
  begin delete from public.audit_log where actor = 'audit-proof'; exception when sqlstate 'GZ020' then hit := true; end;
  if not hit then raise exception 'DELETE on audit_log not blocked'; end if;
  hit := false;
  begin truncate public.audit_log; exception when sqlstate 'GZ020' then hit := true; end;
  if not hit then raise exception 'TRUNCATE on audit_log not blocked'; end if;

  -- DELETE succeeds with the purge flag (transaction-local); UPDATE still does not.
  perform set_config('gatsby.purge', 'on', true);
  hit := false;
  begin update public.audit_log set detail = 'x' where actor = 'audit-proof'; exception when sqlstate 'GZ020' then hit := true; end;
  if not hit then raise exception 'UPDATE on audit_log allowed under purge'; end if;
  delete from public.audit_log where actor = 'audit-proof';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'purge delete removed % rows, expected 1', n; end if;
  perform set_config('gatsby.purge', 'off', true);

  -- Row trigger: one audit row per insert, update and delete on accounts, with before/after.
  insert into public.accounts (email, name, password_hash) values (e, 'Audit Proof', 'secret-hash');
  select * into r from public.audit_log where entity = 'accounts' and entity_id = e and action = 'accounts.insert';
  if not found or r.before is not null or r.after ->> 'name' <> 'Audit Proof' or r.source <> 'trigger' then raise exception 'insert audit row wrong'; end if;
  if r.after ? 'password_hash' then raise exception 'password_hash leaked into audit snapshot'; end if;
  update public.accounts set name = 'Audit Proof 2' where email = e;
  select * into r from public.audit_log where entity = 'accounts' and entity_id = e and action = 'accounts.update';
  if not found or r.before ->> 'name' <> 'Audit Proof' or r.after ->> 'name' <> 'Audit Proof 2' then raise exception 'update audit row wrong'; end if;
  delete from public.accounts where email = e;
  select * into r from public.audit_log where entity = 'accounts' and entity_id = e and action = 'accounts.delete';
  if not found or r.before ->> 'name' <> 'Audit Proof 2' or r.after is not null then raise exception 'delete audit row wrong'; end if;
  select count(*) into n from public.audit_log where entity = 'accounts' and entity_id = e;
  if n <> 3 then raise exception 'expected 3 audit rows, got %', n; end if;

  -- Purge: no audit_log row mentions the student's email afterwards.
  insert into public.accounts (email, name, password_hash) values (e2, 'Audit Proof B', 'secret-hash');
  insert into public.students (email, name) values (e2, 'Audit Proof B');
  insert into public.roster (email, student_id) values (e2, 'proof-id');
  perform public.permanently_delete_student(e2, 'audit-proof-admin');
  select count(*) into n from public.audit_log where audit_log::text like '%' || e2 || '%';
  if n <> 0 then raise exception '% audit rows still contain the purged email', n; end if;
  if not exists (select 1 from public.audit_log where action = 'student.permanently_deleted' and actor = 'audit-proof-admin') then raise exception 'purge marker row missing'; end if;

  -- Cleanup: remove the synthetic rows (purge flag is transaction-local).
  delete from public.roster where email = e2;
  perform set_config('gatsby.purge', 'on', true);
  delete from public.audit_log
  where actor = 'audit-proof-admin' or audit_log::text like '%' || e || '%' or audit_log::text like '%' || e2 || '%';
  perform set_config('gatsby.purge', 'off', true);
end $$;
