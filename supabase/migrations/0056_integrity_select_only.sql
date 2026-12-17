-- #255 (epic #139, ADR 0002 decision 1): service_role becomes SELECT-only on the
-- integrity tables, so a leaked service key or a stray app write cannot rewrite
-- them. SECURITY DEFINER RPCs and triggers run as the table owner and keep working.
-- Idempotent; applied by hand; NEVER apply to production without Josh.
-- Do NOT apply while any app code still writes these tables directly: those
-- writes fail with 42501. Known direct writers at authoring time: roster.update
-- in src/lib/data/supabase/recap.ts (last_seen_at) and slips.ts (slip_school_year).
-- Skipped here: opportunities column grants (#252) and audit_log (#251).
-- Rollback (manual): grant insert, update, delete on
--   public.signups, public.hours_entries, public.hours_batches, public.roster,
--   public.reset_codes to service_role;
begin;

revoke insert, update, delete, truncate, references, trigger on table public.signups from public, anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on table public.signups from service_role;
grant select on table public.signups to service_role;

revoke insert, update, delete, truncate, references, trigger on table public.hours_entries from public, anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on table public.hours_entries from service_role;
grant select on table public.hours_entries to service_role;

revoke insert, update, delete, truncate, references, trigger on table public.hours_batches from public, anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on table public.hours_batches from service_role;
grant select on table public.hours_batches to service_role;

revoke insert, update, delete, truncate, references, trigger on table public.roster from public, anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on table public.roster from service_role;
grant select on table public.roster to service_role;

revoke insert, update, delete, truncate, references, trigger on table public.reset_codes from public, anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on table public.reset_codes from service_role;
grant select on table public.reset_codes to service_role;

commit;
