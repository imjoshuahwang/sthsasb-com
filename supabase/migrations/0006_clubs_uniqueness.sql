-- Real uniqueness constraint behind club_submissions, replacing the
-- read-then-write JS check in src/app/clubs/actions.ts as the actual guard
-- against two concurrent submissions of the same club both succeeding.
-- src/lib/data/supabase.ts submitClubForm catches this constraint's
-- violation (Postgres 23505) and turns it into a clear error instead of
-- crashing, the same pattern already used for public.accounts (see
-- migration 0004's createAccount usage).
--
-- Case-insensitive on club_name because "Key Club" and "key club" filed in
-- the same school_year are the same duplicate the JS check in actions.ts
-- already treats them as.
create unique index if not exists club_submissions_school_year_club_name_idx
  on public.club_submissions (school_year, lower(club_name));
