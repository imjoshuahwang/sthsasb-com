-- Wave 2 gate: make "attendance is awarded exactly once" a database rule
-- instead of a promise the application code makes to itself.
--
-- Why this exists. Confirming attendance writes one hours_entries row carrying
-- that shift's credit. With bonus hours now added on top (0013), the amount at
-- stake per row went up, and the release gate for this work is literally
-- "attendance can never double-award". Until this migration, the only thing
-- preventing a second award for the same signup was an application-level
-- read-then-write in src/lib/data/supabase.ts: look for an existing entry with
-- this signup_id, and skip the insert if one is there.
--
-- That check has two holes, and one of them was actively broken:
--
--   1. It was written with `.maybeSingle()`, which THROWS when more than one
--      row comes back — so in the exact duplicate case it existed to catch, it
--      raised instead of reporting the duplicate. Fixed in application code
--      during Wave 2; this migration is the belt to that braces.
--   2. Even correct, a read-then-write is not atomic. Two concurrent
--      confirmations of the same signup — a double-click, a retried request,
--      Gatsby and the admin UI acting at the same moment — can both read
--      "no entry yet" and both insert. No amount of application care closes
--      that window; only the database can.
--
-- 0001_init.sql created `hours_entries_signup_id_idx` on (signup_id), but it
-- is a plain index, so it makes the lookup fast without making it exclusive.
--
-- Why PARTIAL. signup_id is nullable by design: an admin manual grant and a
-- Gatsby-logged hour have no signup behind them, and there can legitimately be
-- many of those. A plain unique index would treat those NULLs as distinct in
-- Postgres anyway, but stating `where signup_id is not null` says the intent
-- out loud and keeps the index off every manual row.
--
-- Idempotent, like every migration in this project: the dedupe is a no-op on a
-- clean table and `create unique index if not exists` will not re-create an
-- index that is already there.

-- 1. Heal any duplicates already on disk -------------------------------------
--
-- This has to run BEFORE the index: `create unique index` fails outright if
-- the data already violates it, and the whole point of this file is that the
-- old guard could have let duplicates through. Production may or may not have
-- any; this makes the migration safe either way.
--
-- Keep the EARLIEST row per signup and delete the later ones. Earliest, not
-- latest, because the first award is the one the student was told about and
-- the one the audit log already refers to. Ties on created_at fall back to id
-- so the choice is deterministic rather than whichever row Postgres scans
-- first.

with ranked as (
  select
    id,
    row_number() over (
      partition by signup_id
      order by created_at asc, id asc
    ) as rn
  from public.hours_entries
  where signup_id is not null
)
delete from public.hours_entries e
using ranked r
where e.id = r.id
  and r.rn > 1;

-- 2. The constraint ----------------------------------------------------------
--
-- After this, a second insert for the same signup fails loudly with a unique
-- violation instead of silently granting a student twice the hours. The
-- application's existing "already awarded, skip" path still runs first and
-- still handles the ordinary repeat-confirmation case gracefully; this only
-- catches the concurrent race that path cannot see.

create unique index if not exists hours_entries_signup_id_unique_idx
  on public.hours_entries (signup_id)
  where signup_id is not null;

-- Note on the old index: `hours_entries_signup_id_idx` from 0001 is now
-- redundant for lookups (the unique index covers the same leading column) but
-- is deliberately left in place. Dropping indexes is not what this release is
-- for, and it costs nothing to keep.
