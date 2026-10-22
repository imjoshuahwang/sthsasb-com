-- Disposable local-Supabase proof for migration 0033. Run by hand after applying 0029 and 0033 (postgres role).
-- Synthetic data only; one DO block, rolled back by the final raise so nothing persists.
do $$
declare
  e text := 'hours-proof-' || gen_random_uuid()::text || '@example.invalid';
  b uuid := gen_random_uuid(); r jsonb; n int; hit boolean; t numeric; eid uuid;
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

  -- Attendance un-tick voids rather than deletes: exercise set_attendance_atomic on a synthetic signup
  -- by hand (needs an event/opportunity fixture); the guard above already makes a delete impossible.
  raise exception 'HOURS PROOF PASSED (rolled back on purpose)';
end $$;
