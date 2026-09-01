-- The "contract" half of the event/shift split. Run this AFTER the new code is
-- deployed and confirmed working — not before, and not as part of the same step.
--
-- Why it is a separate file. 0013 adds `opportunities.event_id` and backfills a
-- parent event for every existing row, but leaves the column NULLABLE on
-- purpose. That makes 0013 safe to apply at any time against either version of
-- the code: the old code does not know the column exists and simply leaves it
-- null, and the new code always supplies it.
--
-- Adding the NOT NULL constraint is the one step that is NOT order-independent.
-- The code that ran before this release inserts a fixed list of named columns
-- into `opportunities` and `event_id` is not among them, so with the constraint
-- in place that code can read everything but cannot create a shift. Applying it
-- while any such writer is still live — a not-yet-rolled deploy, an old instance
-- still draining, a rollback someone performs later — takes away Mr. Pham's
-- ability to post a shift, and reverting the deploy does not give it back,
-- because the constraint is in the database and not in the code.
--
-- So: deploy first, verify, then run this. If you are not confident the old code
-- is gone, do not run it yet. Nothing breaks by waiting — the application does
-- not depend on this constraint, which is exactly why it can wait. It is a
-- belt-and-braces guarantee that no future code path can create an orphan shift,
-- not something the current release needs.
--
-- Rollback is one statement and is completely safe:
--
--   alter table public.opportunities alter column event_id drop not null;
--
-- Run that if you ever need to put the old code back. Keep the columns and the
-- backfilled events — they cost nothing and make a re-deploy a no-op.

-- 1. Re-parent anything created since 0013 ran ------------------------------
--
-- If any old-code writes landed between 0013 and this file, those rows have a
-- null event_id and would make the constraint fail. Rather than error out and
-- leave someone guessing, adopt them exactly the way 0013 adopted the original
-- legacy rows: each becomes its own single-shift parent event reusing its own
-- uuid, so the pairing cannot be wrong and no mapping table is needed.
--
-- On the expected path this inserts and updates zero rows.

insert into public.opportunity_events (
  id, name, welcome_message, category, default_location, color, created_by, created_at
)
select
  o.id,
  o.title,
  o.description,
  o.category,
  case when coalesce(o.location, '') = '' then 'Room 803' else o.location end,
  o.color,
  o.created_by,
  o.created_at
from public.opportunities o
where o.event_id is null
on conflict (id) do nothing;

update public.opportunities o
   set event_id = o.id
 where o.event_id is null;

-- 2. Now the constraint can be applied safely -------------------------------
--
-- Guarded so a genuine failure stops here loudly instead of half-applying, and
-- idempotent so re-running this file is a no-op.

do $$
declare
  unparented bigint;
begin
  select count(*) into unparented from public.opportunities where event_id is null;

  if unparented > 0 then
    raise exception
      'Refusing to set opportunities.event_id NOT NULL: % row(s) still have no parent event after the adoption pass above. Investigate before re-running.',
      unparented;
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'opportunities'
       and column_name = 'event_id'
       and is_nullable = 'YES'
  ) then
    alter table public.opportunities alter column event_id set not null;
    raise notice 'opportunities.event_id is now NOT NULL.';
  else
    raise notice 'opportunities.event_id was already NOT NULL — nothing to do.';
  end if;
end
$$;
