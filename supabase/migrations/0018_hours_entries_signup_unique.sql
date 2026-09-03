-- Red-team fix: attendance double-credit race. src/lib/data/supabase.ts
-- setAttendance used to check for an existing hours_entries row by
-- signup_id, then insert if none existed — a read-then-write with an
-- awaited round trip in between and no constraint behind it, so two
-- concurrent "mark attendance" calls for the same signup could both pass
-- the check and both insert, double-crediting hours.
--
-- Partial (signup_id is not null) because plenty of legitimate
-- hours_entries rows have no signup_id at all (admin_manual grants,
-- gatsby-logged hours, the historical import) and must stay free to
-- coexist — only rows tied to a real signup need to be unique per signup.
create unique index if not exists hours_entries_signup_id_unique_idx
  on public.hours_entries (signup_id)
  where signup_id is not null;
