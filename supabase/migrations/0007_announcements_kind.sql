-- 0007 — structured announcement kind.
--
-- Announcements were previously undifferentiated text lines. `kind` lets the
-- daily slide deck and the admin panel distinguish routine info from
-- time-boxed events and urgent notices. Additive and re-runnable.

alter table public.announcements
  add column if not exists kind text not null default 'info'
    check (kind in ('info', 'event', 'urgent'));
