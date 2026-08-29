-- Supports the real-roster import (src/lib/data/seed/roster.ts, triggered
-- from /admin/import): historical hours entries from the district export
-- must render distinctly from hours earned live in the app, and the import
-- must be safely re-runnable without ever duplicating a row.
--
-- `historical` is the UI flag (see HoursEntry.historical in src/lib/types.ts).
-- `historical_import_key` is a stable per-row key (e.g. "hist_0007", built
-- from the row's position in SEED_HOURS) that importRoster() upserts on, so
-- clicking the import button twice is a no-op the second time. Plain
-- (non-partial) unique constraint: Postgres treats every NULL as distinct,
-- so the many ordinary hours_entries rows with no key never collide.

alter table public.hours_entries
  add column if not exists historical boolean not null default false,
  add column if not exists historical_import_key text;

do $$
begin
  alter table public.hours_entries
    add constraint hours_entries_historical_import_key_key unique (historical_import_key);
exception
  when duplicate_object then null;
end $$;
