-- Seed data ported 1:1 from src/lib/data/mock.ts's seed(). Fixed UUIDs so
-- foreign keys (signups -> opportunities, hours_entries -> signups) line up
-- deterministically across reseeds. Demo students only — never real ones.

-- ---------------------------------------------------------------------------
-- Opportunities
-- ---------------------------------------------------------------------------
insert into public.opportunities
  (id, title, description, location, starts_at, ends_at, capacity, hours_value, color, status, created_by, created_at)
values
  ('00000000-0000-4000-8000-000000000001', 'After-School Help — Mr. Pham',
   'General ASB workroom help: prep for Club Rush, poster hanging, whatever the day needs. Check in with Mr. Pham when you arrive.',
   'Room 803', '2026-08-25T22:40:00Z', '2026-09-26T00:30:00Z', 8, 2, '#3b5bdb', 'open',
   'phamm@esuhsd.org', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000002', 'After-School Help — Mr. Pham',
   'General ASB workroom help. Check in with Mr. Pham when you arrive.',
   'Room 803', '2026-08-26T22:40:00Z', '2026-08-27T00:30:00Z', 8, 2, '#3b5bdb', 'open',
   'phamm@esuhsd.org', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000003', 'After-School Help — Mr. Pham',
   'General ASB workroom help. Check in with Mr. Pham when you arrive.',
   'Room 803', '2026-08-27T22:40:00Z', '2026-08-28T00:30:00Z', 8, 2, '#3b5bdb', 'open',
   'phamm@esuhsd.org', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000004', 'Club Rush Setup',
   'Set up tables and signage for Club Rush before lunch. Report to the ASB table at the top of the quad.',
   'Quad', '2026-08-28T18:30:00Z', '2026-08-28T20:00:00Z', 12, 1.5, '#e8590c', 'open',
   'phamm@esuhsd.org', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000005', 'HOCO Poster Painting',
   'Paint hallway posters for Homecoming week. Bring clothes you can get paint on.',
   'Room 803', '2026-09-02T22:40:00Z', '2026-09-03T00:40:00Z', 10, 2, '#9c36b5', 'open',
   'phamm@esuhsd.org', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000006', 'Football Game Concessions',
   'Run the snack shack during the home opener. Two shifts rotate; you get a break at halftime.',
   'Snack Shack', '2026-08-29T00:00:00Z', '2026-08-29T04:00:00Z', 6, 4, '#2f9e44', 'open',
   'phamm@esuhsd.org', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000007', 'Homecoming Dance Cleanup',
   'Draft — date pending facilities confirmation.',
   'Gym', '2026-09-27T05:00:00Z', '2026-09-27T07:00:00Z', 15, 2, '#1971c2', 'draft',
   'phamm@esuhsd.org', '2026-08-20T09:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Students (profile directory — upserted so the demo roster has rows)
-- ---------------------------------------------------------------------------
insert into public.students (email, name) values
  ('atran12@students.esuhsd.org', 'Alex Tran'),
  ('blee34@students.esuhsd.org', 'Bailey Lee'),
  ('cnguyen56@students.esuhsd.org', 'Casey Nguyen'),
  ('dpatel78@students.esuhsd.org', 'Devan Patel'),
  ('egarcia90@students.esuhsd.org', 'Elena Garcia'),
  ('fkim11@students.esuhsd.org', 'Felix Kim'),
  ('gsingh22@students.esuhsd.org', 'Gia Singh'),
  ('hchavez33@students.esuhsd.org', 'Hugo Chavez-Reyes')
on conflict (email) do nothing;

-- ---------------------------------------------------------------------------
-- Signups — fills Football Game Concessions to 6 confirmed + 2 waitlist
-- (capacity 6, 8 active signups, ordered by created_at).
-- ---------------------------------------------------------------------------
insert into public.signups (id, opportunity_id, student_email, student_name, state, attended, wants_reminder, created_at)
values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000006', 'atran12@students.esuhsd.org', 'Alex Tran', 'active', null, true,  '2026-08-21T00:15:00Z'),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000006', 'blee34@students.esuhsd.org', 'Bailey Lee', 'active', null, false, '2026-08-21T01:15:00Z'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000006', 'cnguyen56@students.esuhsd.org', 'Casey Nguyen', 'active', null, true,  '2026-08-21T02:15:00Z'),
  ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-000000000006', 'dpatel78@students.esuhsd.org', 'Devan Patel', 'active', null, false, '2026-08-21T03:15:00Z'),
  ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-000000000006', 'egarcia90@students.esuhsd.org', 'Elena Garcia', 'active', null, true,  '2026-08-21T04:15:00Z'),
  ('00000000-0000-4000-8000-000000000106', '00000000-0000-4000-8000-000000000006', 'fkim11@students.esuhsd.org', 'Felix Kim', 'active', null, false, '2026-08-21T05:15:00Z'),
  ('00000000-0000-4000-8000-000000000107', '00000000-0000-4000-8000-000000000006', 'gsingh22@students.esuhsd.org', 'Gia Singh', 'active', null, true,  '2026-08-21T06:15:00Z'),
  ('00000000-0000-4000-8000-000000000108', '00000000-0000-4000-8000-000000000006', 'hchavez33@students.esuhsd.org', 'Hugo Chavez-Reyes', 'active', null, false, '2026-08-21T07:15:00Z')
on conflict (id) do nothing;

-- A couple of signups on the Tuesday shift (opportunity 0001).
insert into public.signups (id, opportunity_id, student_email, student_name, state, attended, wants_reminder, created_at)
values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000001', 'atran12@students.esuhsd.org', 'Alex Tran', 'active', null, false, '2026-08-22T16:00:00Z'),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000001', 'blee34@students.esuhsd.org', 'Bailey Lee', 'active', null, false, '2026-08-22T16:00:00Z'),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000001', 'cnguyen56@students.esuhsd.org', 'Casey Nguyen', 'active', null, false, '2026-08-22T16:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Existing earned hours so My Hours and the leaderboard have shape.
-- ---------------------------------------------------------------------------
insert into public.hours_entries (id, student_email, student_name, hours, note, source, created_by, created_at)
values
  ('00000000-0000-4000-8000-000000000301', 'atran12@students.esuhsd.org', 'Alex Tran', 6, 'Welcome Week setup', 'admin_manual', 'phamm@esuhsd.org', '2026-08-15T20:00:00Z'),
  ('00000000-0000-4000-8000-000000000302', 'blee34@students.esuhsd.org', 'Bailey Lee', 4, 'Freshman orientation', 'admin_manual', 'phamm@esuhsd.org', '2026-08-15T20:00:00Z'),
  ('00000000-0000-4000-8000-000000000303', 'cnguyen56@students.esuhsd.org', 'Casey Nguyen', 9.5, 'Summer inventory + orientation', 'admin_manual', 'phamm@esuhsd.org', '2026-08-15T20:00:00Z'),
  ('00000000-0000-4000-8000-000000000304', 'dpatel78@students.esuhsd.org', 'Devan Patel', 2, 'Poster run', 'admin_manual', 'phamm@esuhsd.org', '2026-08-15T20:00:00Z'),
  ('00000000-0000-4000-8000-000000000305', 'egarcia90@students.esuhsd.org', 'Elena Garcia', 3, 'Office help', 'admin_manual', 'phamm@esuhsd.org', '2026-08-15T20:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Club submissions — the 12 clean 26-27 rows.
-- ---------------------------------------------------------------------------
insert into public.club_submissions
  (id, club_name, advisor1, advisor2, president_name, president_phone, president_email, club_email, social_handle, meeting_schedule, meeting_location, submitted_by, school_year, created_at)
values
  ('00000000-0000-4000-8000-000000000401', 'Hands-on Healthcare', 'Mr. Ryan', null, 'Madison Matsui & Riya Mohari', 'on file', 'on file', 'hohc.sths@gmail.com', null, 'Every other Wednesday @ lunch', 'Room 413', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000402', 'HSAFP', 'Sara Bourbour', null, 'Sieun Kwon', 'on file', 'on file', 'kwonsieun9470@students.esuhsd.org', null, 'Thursday Lunch', 'Room 402', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000403', 'Reading Club', 'Christine Szelong', null, 'Manuel Searcy', 'on file', 'on file', '', null, 'Every Thursday during lunch', 'Room 401', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000404', 'EconVenture', 'Mr. Niazmand', null, 'Siyan Mu', 'on file', 'on file', 'musiyan1351@students.esuhsd.org', null, 'Tue or Wed at lunch', 'Room 505 / Room 201', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000405', 'Model United Nations', 'Bryan Phipps', null, 'Siyan Mu', 'on file', 'on file', 'sg@scvmun.com', null, 'Wed 3-5pm, Thu lunch', 'Rooms 217/218', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000406', 'History Club', 'Bryan Phipps', null, 'Siyan Mu', 'on file', 'on file', '', null, 'Every second Monday after 7th', 'Room 217', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000407', 'STHS Book Club', 'Benjamin Chang', null, 'Isabella Wong', 'on file', 'on file', '', null, 'Every Tuesday during lunch', 'Library', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000408', 'Biocritters', 'Brendan O''Connor', null, 'Amaris Balandra', 'on file', 'on file', 'biocrittersst@gmail.com', null, 'Every other Wednesday at lunch', 'Room 525', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000409', 'Arts N Crafts', 'Autumn Juhl', null, 'Kayla Nguyen, Sunny Liu', 'on file', 'on file', 'artclubsths@gmail.com', null, 'Every other Thursday at lunch', 'Room 105', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000410', 'Saintly Magazine', 'Brendan O''Connor', null, 'Kayla Nguyen', 'on file', 'on file', 'thesaintlymagazine@gmail.com', null, 'Tuesdays at first break; monthly', 'Room 302', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000411', 'Women Empowerment Club', 'Jayson Chang', null, 'Ajooni Mendenhall', 'on file', 'on file', 'sthsweclub@gmail.com', null, 'Every other Friday at lunch', 'Room 201', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000412', 'Aerospace and Rocketry Club', 'Ms. Krempasky', null, 'Arav Kumar', 'on file', 'on file', 'arav13579kumar@gmail.com', null, 'Wednesdays 3:00-3:30', 'Room 503', 'seed@sthsasb.com', '2026-27', '2026-08-20T12:00:00Z')
on conflict (id) do nothing;
