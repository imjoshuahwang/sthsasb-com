-- Hours RPCs, ledger guard, v_student_totals (#158, #167, epic #139). WIP: partial.
-- Idempotent; applied by hand; NEVER apply to production without Josh.
-- Rollback: drop trigger hours_entries_ledger_guard; drop functions guard_hours_entries_ledger,
--   adjust_hours_bulk, undo_hours_batch; drop view v_student_totals.
-- TODO still: resolve_hours_request, cap trigger on UPDATE OF status, void-not-delete in
--   undo_triage_credit_decision / resolve_triage_credit_decision, permanently_delete_student purge wrap,
--   leaderboard_students rewrite over the view, 'request' in the source check. Do these BEFORE
--   relying on the ledger guard, which would break the existing delete paths.
begin;

create or replace function public.guard_hours_entries_ledger()
returns trigger language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if tg_op = 'DELETE' then
    if current_setting('gatsby.purge', true) = 'on' then return old; end if;
    raise exception 'hours ledger is append-only; void instead' using errcode = 'GZ021';
  end if;
  if old.voided_at is not null
     or (to_jsonb(new) - 'voided_at' - 'voided_by' - 'void_reason')
        is distinct from (to_jsonb(old) - 'voided_at' - 'voided_by' - 'void_reason') then
    raise exception 'hours ledger rows cannot be edited; void instead' using errcode = 'GZ021';
  end if;
  return new;
end $$;
-- NOT attached yet: attach (below) only once the delete paths above are converted.
-- drop trigger if exists hours_entries_ledger_guard on public.hours_entries;
-- create trigger hours_entries_ledger_guard before update or delete on public.hours_entries
--   for each row execute function public.guard_hours_entries_ledger();

create or replace function public.adjust_hours_bulk(p_batch_id uuid, p_emails text[], p_hours numeric, p_note text, p_actor text)
returns jsonb language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_emails text[]; v_bad text[]; v_new int; v_count int;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select coalesce(array_agg(distinct lower(btrim(e))), '{}') into v_emails from unnest(p_emails) e;
  if coalesce(array_length(v_emails, 1), 0) = 0 then raise exception 'Select at least one student.' using errcode = '22023'; end if;
  insert into public.hours_batches(id, kind, actor, note) values (p_batch_id, 'bulk_adjust', p_actor, p_note)
    on conflict (id) do nothing;
  get diagnostics v_new = row_count;
  if v_new = 0 then
    select entry_count into v_count from public.hours_batches where id = p_batch_id;
    return jsonb_build_object('batch_id', p_batch_id, 'inserted', 0, 'entry_count', v_count, 'replayed', true);
  end if;
  select coalesce(array_agg(e), '{}') into v_bad from unnest(v_emails) e
    where not exists (select 1 from public.roster r where r.email = e and coalesce((to_jsonb(r)->>'active')::boolean, true));
  if array_length(v_bad, 1) > 0 then
    raise exception 'Some students are not on the roster.' using errcode = 'GZ009', detail = array_to_string(v_bad, ',');
  end if;
  insert into public.hours_entries(student_email, student_name, hours, note, source, created_by, batch_id)
    select r.email, coalesce(nullif(btrim(to_jsonb(r)->>'display_name'), ''), r.email), p_hours, p_note, 'admin_manual', p_actor, p_batch_id
    from public.roster r where r.email = any(v_emails);
  get diagnostics v_count = row_count;
  update public.hours_batches set entry_count = v_count where id = p_batch_id;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'hours.bulk_adjust', 'hours_batch', p_batch_id::text, p_hours || 'h x ' || v_count);
  return jsonb_build_object('batch_id', p_batch_id, 'inserted', v_count);
end $$;

create or replace function public.undo_hours_batch(p_batch_id uuid, p_actor text)
returns jsonb language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare b public.hours_batches%rowtype; v_n int;
begin
  perform set_config('gatsby.actor', p_actor, true);
  select * into b from public.hours_batches where id = p_batch_id for update;
  if not found then raise exception 'That batch does not exist.' using errcode = 'P0002'; end if;
  if b.undone_at is not null then raise exception 'That batch was already undone.' using errcode = 'GZ007'; end if;
  perform 1 from public.hours_entries where batch_id = p_batch_id order by id for update;
  update public.hours_entries set voided_at = now(), voided_by = p_actor, void_reason = 'batch undone'
    where batch_id = p_batch_id and voided_at is null;
  get diagnostics v_n = row_count;
  update public.hours_batches set undone_at = now(), undone_by = p_actor where id = p_batch_id;
  insert into public.audit_log(actor, action, entity, entity_id, detail)
    values (p_actor, 'hours.batch_undo', 'hours_batch', p_batch_id::text, 'Voided ' || v_n || ' entries');
  return jsonb_build_object('voided', v_n);
end $$;

create or replace view public.v_student_totals as
  select h.student_email, sum(h.hours) as total_hours,
         (array_agg(h.student_name order by h.created_at desc, h.id desc))[1] as student_name
  from public.hours_entries h
  where h.voided_at is null and h.created_at <= now()
  group by h.student_email;
revoke all on public.v_student_totals from public, anon, authenticated;
grant select on public.v_student_totals to service_role;

do $$
declare f text;
begin
  foreach f in array array['public.adjust_hours_bulk(uuid,text[],numeric,text,text)', 'public.undo_hours_batch(uuid,text)'] loop
    execute format('alter function %s owner to postgres', f);
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke all on function public.guard_hours_entries_ledger() from public, anon, authenticated, service_role;

commit;
