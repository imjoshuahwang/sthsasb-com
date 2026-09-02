-- Red-team fix: unbounded hours adjustments. hours_entries.hours is
-- numeric(6,2) (0001_init.sql), which silently rejects anything with an
-- absolute value at or above 10000 (e.g. a typo like 50000 meant to be 5.0).
-- src/lib/data/supabase.ts and src/lib/data/mock.ts's adjustHours() now both
-- reject the same range in application code (|hours| > 999), so a bad input
-- fails the same way in both backends instead of the mock silently accepting
-- it while Supabase 500s with a numeric-overflow error. This CHECK is the
-- backstop: the app-level guard only covers adjustHours' own callers
-- (src/app/api/gatsby/manage/_lib/actions.ts's log_hours/adjust_hours,
-- src/app/admin/hours/actions.ts's adjustHoursAction) — anything that writes
-- to hours_entries by any other path (a future admin tool, a direct SQL
-- fix-up, etc.) still can't hand the column a value outside this range.
-- 999 is comfortably under the numeric(6,2) ceiling of 9999.99 and far past
-- any real volunteer-hours correction; the existing historical import tops
-- out at 16 hours per row, so this can't break current data.
alter table public.hours_entries
  add constraint hours_entries_hours_bounded_check check (hours >= -999 and hours <= 999);

-- Query-storm follow-up: a plain created_at-desc index for the common "most
-- recent hours activity" read pattern (e.g. an admin audit/report view
-- ordering the whole table by created_at without a student_email filter,
-- which hours_entries_student_email_idx (student_email, created_at desc)
-- from 0001_init.sql can't serve as a leading column).
create index if not exists hours_entries_created_at_idx
  on public.hours_entries (created_at desc);
