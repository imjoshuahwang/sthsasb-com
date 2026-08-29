-- Category classification for club_submissions — powers the admin clubs
-- table's filter tabs (src/components/admin/clubs-table.tsx). Free text, not
-- an enum, same pattern as opportunities.category (migration 0001): Mr. Pham
-- can introduce a new bucket without a migration. Not sensitive, so it's also
-- exposed on the SafeClub public projection (src/lib/types.ts) alongside the
-- other public-safe columns already selected explicitly in
-- listClubsPublic() — see src/lib/data/supabase.ts.
--
-- Existing rows backfill to 'Other' since nothing in this migration
-- classifies them retroactively; the seed data (dev/mock only) is
-- hand-classified in src/lib/data/seed/clubs.ts instead.
alter table public.club_submissions
  add column if not exists category text not null default 'Other';
