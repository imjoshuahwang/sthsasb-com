-- Disposable local-Supabase proof for migration 0033. Run by hand after applying 0029 and 0033 (postgres role).
-- Synthetic data only; one DO block, rolled back by the final raise so nothing persists.
do $$
declare
  e text := 'hours-proof-' || gen_random_uuid()::text || '@example.invalid';
  b uuid := gen_random_uuid(); r jsonb; n int; hit boolean; t numeric; eid uuid; oid uuid; evid uuid; sid uuid; e2 text := 'hours-proof2-' || gen_random_uuid()::text || '@example.invalid'; hid uuid;
begin
  insert into public.accounts (email, name, password_hash) values (e, 'Hours Proof', 'x');
  insert into public.roster (email, student_id) values (e, 'proof-' || substr(e, 13, 8));

  -- same batch twice -> one batch, entries inserted once
  perform public.adjust_hours_bulk(b, array[e], 2, 'proof', 'hours-proof');
  r := public.adjust_hours_bulk(b, array[e], 2, 'proof', 'hours-proof');
  if not coalesce((r->>'replayed')::boolean, false) then raise exception 'replay not flagged'; end if;
  select count(*) into n from public.hours_batches where id = b;
  if n <> 1 then raise exception 'expected 1 batch, got %', n; end if;
  select count(*) into n from public.hours_entries where batch_id = b;
  if n <> 1 then raise exception 'expected 1 entry, got %', n; end if;
  select total_hours into t from public.v_student_totals where student_email = e;
  if t <> 2 then raise exception 'total % <> 2', t; end if;

  -- ledger rows cannot be updated (other than voiding) or deleted
  hit := false;
  begin update public.hours_entries set hours = 99 where batch_id = b; exception when sqlstate 'GZ021' then hit := true; end;
  if not hit then raise exception 'UPDATE on ledger not blocked'; end if;
  hit := false;
  begin delete from public.hours_entries where batch_id = b; exception when sqlstate 'GZ021' then hit := true; end;
  if not hit then raise exception 'DELETE on ledger not blocked'; end if;

  -- undo voids (never deletes); v_student_totals skips voided; undo twice -> GZ007
  r := public.undo_hours_batch(b, 'hours-proof');
  if (r->>'voided')::int <> 1 then raise exception 'expected 1 voided'; end if;
  select count(*) into n from public.hours_entries where batch_id = b and voided_at is not null;
  if n <> 1 then raise exception 'entry was not kept as voided'; end if;
  if exists (select 1 from public.v_student_totals where student_email = e) then raise exception 'voided hours still counted'; end if;
  hit := false;
  begin perform public.undo_hours_batch(b, 'hours-proof'); exception when sqlstate 'GZ007' then hit := true; end;
  if not hit then raise exception 'second undo not rejected with GZ007'; end if;

  -- non-roster email -> GZ009
  hit := false;
  begin perform public.adjust_hours_bulk(gen_random_uuid(), array['nobody-' || e], 1, 'x', 'hours-proof'); exception when sqlstate 'GZ009' then hit := true; end;
  if not hit then raise exception 'non-roster email not rejected'; end if;

  -- a voided row can never be un-voided
  insert into public.hours_entries (student_email, student_name, hours, source, created_by) values (e, 'Hours Proof', 1, 'request', 'hours-proof') returning id into eid;
  update public.hours_entries set voided_at = now(), voided_by = 'hours-proof', void_reason = 'proof' where id = eid;
  hit := false;
  begin update public.hours_entries set voided_at = null, voided_by = null, void_reason = null where id = eid; exception when sqlstate 'GZ021' then hit := true; end;
  if not hit then raise exception 'un-voiding not blocked'; end if;

  -- purge flag lets a delete through (privacy deletion path)
  perform set_config('gatsby.purge', 'on', true);
  delete from public.hours_entries where student_email = e;
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'purge delete removed % rows, expected 2', n; end if;
  perform set_config('gatsby.purge', 'off', true);

  -- Tick -> un-tick -> re-tick via the 0033 credit RPCs: void never delete, partial unique index allows a fresh live entry.
  insert into public.opportunity_events (name, created_by) values ('Hours Proof Event', 'hours-proof') returning id into evid;
  insert into public.opportunities (event_id, title, starts_at, ends_at, capacity, hours_value, status, created_by)
    values (evid, 'Hours Proof Event', now() - interval '2 hours', now() - interval '1 hour', 5, 3, 'closed', 'hours-proof') returning id into oid;
  insert into public.signups (opportunity_id, student_email, student_name) values (oid, e, 'Hours Proof') returning id into sid;
  r := public.resolve_triage_credit_decision('att:' || sid, 'yes', 'hours-proof', 'hours-proof-session');
  if not (r->>'ok')::boolean then raise exception 'tick failed: %', r; end if;
  select count(*) into n from public.hours_entries where signup_id = sid and voided_at is null;
  if n <> 1 then raise exception 'tick: expected 1 live entry, got %', n; end if;
  select total_hours into t from public.v_student_totals where student_email = e;
  if t is distinct from 3 then raise exception 'tick: total % <> 3', t; end if;
  select id into eid from public.hours_entries where signup_id = sid and voided_at is null;

  r := public.resolve_triage_credit_decision('att:' || sid, 'no', 'hours-proof', 'hours-proof-session');
  if not (r->>'ok')::boolean then raise exception 'un-tick failed: %', r; end if;
  select count(*) into n from public.hours_entries where id = eid and voided_at is not null and voided_by = 'hours-proof';
  if n <> 1 then raise exception 'un-tick: entry was not kept as voided'; end if;
  select count(*) into n from public.hours_entries where signup_id = sid;
  if n <> 1 then raise exception 'un-tick: expected 1 row total (void, not delete), got %', n; end if;
  if exists (select 1 from public.v_student_totals where student_email = e) then raise exception 'un-tick: voided hours still counted'; end if;

  r := public.resolve_triage_credit_decision('att:' || sid, 'yes', 'hours-proof', 'hours-proof-session');
  if not (r->>'ok')::boolean then raise exception 're-tick failed: %', r; end if;
  select count(*) into n from public.hours_entries where signup_id = sid;
  if n <> 2 then raise exception 're-tick: expected 2 rows (1 voided + 1 new), got %', n; end if;
  select count(*) into n from public.hours_entries where signup_id = sid and voided_at is null and id <> eid;
  if n <> 1 then raise exception 're-tick: expected 1 NEW live entry, got %', n; end if;
  select total_hours into t from public.v_student_totals where student_email = e;
  if t is distinct from 3 then raise exception 're-tick: total % <> 3 (counted once)', t; end if;

  -- undo of the re-tick decision voids the new entry too (undo_triage_credit_decision)
  select id into hid from public.triage_history where card_id = 'att:' || sid order by at desc, id desc limit 1;
  r := public.undo_triage_credit_decision(hid, 'hours-proof');
  if not (r->>'ok')::boolean then raise exception 'triage undo failed: %', r; end if;
  select count(*) into n from public.hours_entries where signup_id = sid and voided_at is null;
  if n <> 0 then raise exception 'triage undo: % live entries remain', n; end if;
  select count(*) into n from public.hours_entries where signup_id = sid;
  if n <> 2 then raise exception 'triage undo: rows deleted, % left', n; end if;

  -- Account rename: student_email may change (FK cascade), any other column edit still raises GZ021
  insert into public.accounts (email, name, password_hash) values (e2, 'Hours Proof 2', 'x');
  update public.hours_entries set student_email = e2 where signup_id = sid;
  select count(*) into n from public.hours_entries where signup_id = sid and student_email = e2;
  if n <> 2 then raise exception 'rename: expected 2 rows moved, got %', n; end if;
  hit := false;
  begin update public.hours_entries set hours = 99 where signup_id = sid; exception when sqlstate 'GZ021' then hit := true; end;
  if not hit then raise exception 'rename must not open other column edits'; end if;

  -- DELETE of a credit entry is still blocked
  hit := false;
  begin delete from public.hours_entries where signup_id = sid; exception when sqlstate 'GZ021' then hit := true; end;
  if not hit then raise exception 'DELETE on credit entries not blocked'; end if;

  raise exception 'HOURS PROOF PASSED (rolled back on purpose)';
end $$;
