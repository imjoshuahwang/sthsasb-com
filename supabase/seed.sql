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

-- ---------------------------------------------------------------------------
-- Clubs registry — the same 12 clubs, promoted into the canonical registry
-- that paperwork/discovery point at (purpose + category_tags from mock.ts's
-- registryMeta). Officer emails reuse the fake demo roster so the officer
-- paperwork views work out of the box: Alex Tran runs MUN, Bailey Lee runs
-- Aerospace & Rocketry — never real students.
-- ---------------------------------------------------------------------------
insert into public.clubs
  (id, name, school_year, purpose, advisor1, advisor2, president_name, president_email,
   officer_emails, club_email, social_handle, meeting_schedule, meeting_location,
   photo_urls, category_tags, asb_account_number, active, source, created_at, updated_at)
values
  ('00000000-0000-4000-8000-000000000501', 'Hands-on Healthcare', '2026-27',
   'Hands-on medical skills and healthcare careers.', 'Mr. Ryan', null, 'Madison Matsui & Riya Mohari', null,
   '{}', 'hohc.sths@gmail.com', null, 'Every other Wednesday @ lunch', 'Room 413',
   '{}', '{medicine,career,service}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000502', 'HSAFP', '2026-27',
   'Health sciences and future professionals.', 'Sara Bourbour', null, 'Sieun Kwon', null,
   '{}', 'kwonsieun9470@students.esuhsd.org', null, 'Thursday Lunch', 'Room 402',
   '{}', '{medicine,career}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000503', 'Reading Club', '2026-27',
   'Read and discuss books together.', 'Christine Szelong', null, 'Manuel Searcy', null,
   '{}', null, null, 'Every Thursday during lunch', 'Room 401',
   '{}', '{arts,community}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000504', 'EconVenture', '2026-27',
   'Economics and personal finance for real life.', 'Mr. Niazmand', null, 'Siyan Mu', null,
   '{}', 'musiyan1351@students.esuhsd.org', null, 'Tue or Wed at lunch', 'Room 505 / Room 201',
   '{}', '{business,academic}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000505', 'Model United Nations', '2026-27',
   'Geopolitical debate conferences and diplomacy.', 'Bryan Phipps', null, 'Siyan Mu', null,
   '{atran12@students.esuhsd.org}', 'sg@scvmun.com', null, 'Wed 3-5pm, Thu lunch', 'Rooms 217/218',
   '{}', '{debate,academic,travel}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000506', 'History Club', '2026-27',
   'Explore history beyond the classroom.', 'Bryan Phipps', null, 'Siyan Mu', null,
   '{}', null, null, 'Every second Monday after 7th', 'Room 217',
   '{}', '{academic,community}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000507', 'STHS Book Club', '2026-27',
   'A community for readers and literature fans.', 'Benjamin Chang', null, 'Isabella Wong', null,
   '{}', null, null, 'Every Tuesday during lunch', 'Library',
   '{}', '{arts,community}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000508', 'Biocritters', '2026-27',
   'Hands-on biology and living things.', 'Brendan O''Connor', null, 'Amaris Balandra', null,
   '{}', 'biocrittersst@gmail.com', null, 'Every other Wednesday at lunch', 'Room 525',
   '{}', '{stem,academic}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000509', 'Arts N Crafts', '2026-27',
   'Make art, learn crafts, decompress.', 'Autumn Juhl', null, 'Kayla Nguyen, Sunny Liu', null,
   '{}', 'artclubsths@gmail.com', null, 'Every other Thursday at lunch', 'Room 105',
   '{}', '{arts,community}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000510', 'Saintly Magazine', '2026-27',
   'Student writing and publishing.', 'Brendan O''Connor', null, 'Kayla Nguyen', null,
   '{}', 'thesaintlymagazine@gmail.com', null, 'Tuesdays at first break; monthly', 'Room 302',
   '{}', '{arts,media}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000511', 'Women Empowerment Club', '2026-27',
   'Community and advocacy for women at ST.', 'Jayson Chang', null, 'Ajooni Mendenhall', null,
   '{}', 'sthsweclub@gmail.com', null, 'Every other Friday at lunch', 'Room 201',
   '{}', '{community,advocacy}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z'),

  ('00000000-0000-4000-8000-000000000512', 'Aerospace and Rocketry Club', '2026-27',
   'Build and fly rockets; aerospace careers.', 'Ms. Krempasky', null, 'Arav Kumar', null,
   '{blee34@students.esuhsd.org}', 'arav13579kumar@gmail.com', null, 'Wednesdays 3:00-3:30', 'Room 503',
   '{}', '{stem,engineering}', null, true, 'club_form', '2026-08-20T12:00:00Z', '2026-08-20T12:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Paperwork — realistic rows shaped like the real tracker (Meetings #1-#4,
-- Aug 2026), spanning every pipeline stage. Ported 1:1 from mock.ts's pw()
-- calls; timestamps mirror its fixed "now" of 2026-08-24T18:00:00Z.
-- ---------------------------------------------------------------------------
insert into public.paperwork_requests
  (id, kind, club_id, club_name_raw, title, amount, status, tabled_reason_code, tabled_reason_note,
   meeting_number, meeting_date, asb_label, po_number, submitted_by, source, notes,
   created_at, updated_at, submitted_at, decided_at, closed_at)
values
  ('00000000-0000-4000-8000-000000000601', 'rpo', null, 'Cross Country - Scott Young',
   'Hotel rooms for SoCal invite competition', 1600, 'po_issued', null, null,
   4, '2026-08-19', '#1', 'PO-2611', null, 'import', null,
   '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', null),

  ('00000000-0000-4000-8000-000000000602', 'rpo', '00000000-0000-4000-8000-000000000505', 'Model United Nations',
   'Gunn Model United Nations registration', 3500, 'approved', null, null,
   3, '2026-08-12', null, null, 'atran12@students.esuhsd.org', 'app', null,
   '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', null),

  ('00000000-0000-4000-8000-000000000603', 'rpo', null, 'Girl''s Tennis - Amazon',
   'Cases of tennis balls', 275, 'labeled', null, null,
   4, '2026-08-19', '#3', null, null, 'import', null,
   '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', null),

  ('00000000-0000-4000-8000-000000000604', 'rpo', null, 'Media Journalism - Folgers Graphics',
   'Newspaper hard copies, both semesters', 3000, 'tabled', 'no_activation_form',
   'Tabled for not having a club activation form',
   3, '2026-08-12', null, null, null, 'import', null,
   '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', null),

  ('00000000-0000-4000-8000-000000000605', 'rpo', null, 'Spirit Leaders - Jamz Cheer and Dance',
   'Camp registration and fees', 13500, 'closed', null, null,
   1, '2026-06-17', '#5', 'PO-2590', null, 'import', null,
   '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z'),

  ('00000000-0000-4000-8000-000000000606', 'rpo', null, 'ASB Homecoming Dance',
   'Fans for hoco dance', 2100, 'check_cut', null, null,
   4, '2026-08-19', '#8', 'PO-2618', null, 'import', null,
   '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', null),

  ('00000000-0000-4000-8000-000000000607', 'rpo', '00000000-0000-4000-8000-000000000512', 'Aerospace and Rocketry Club',
   'Model rocket kits and motors', 480, 'submitted', null, null,
   null, null, null, null, 'blee34@students.esuhsd.org', 'app', null,
   '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', null, null),

  ('00000000-0000-4000-8000-000000000608', 'fundraiser', '00000000-0000-4000-8000-000000000505', 'Model United Nations',
   'See''s Candy boxes individual sales', null, 'signatures', null, null,
   3, '2026-08-12', null, null, 'atran12@students.esuhsd.org', 'app', null,
   '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', null),

  ('00000000-0000-4000-8000-000000000609', 'club_activation', null, 'Science Olympiad',
   '2026-27 club activation', null, 'labeled', null, null,
   4, '2026-08-19', '#1', null, null, 'import', null,
   '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', null),

  ('00000000-0000-4000-8000-000000000610', 'transfer', null, 'ASB → Football',
   'Repaying loan', 10000, 'closed', null, null,
   4, '2026-08-19', null, null, null, 'import', null,
   '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z', '2026-08-24T18:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Notification — the MUN RPO approval, so the officer feed demos out of the
-- box (mirrors mock.ts's single seeded notification).
-- ---------------------------------------------------------------------------
insert into public.notifications
  (id, recipient_email, kind, title, body, paperwork_id, created_at, read_at, delivered_to_gatsby_at)
values
  ('00000000-0000-4000-8000-000000000701', 'atran12@students.esuhsd.org', 'paperwork_status',
   'RPO approved', 'Your RPO "Gunn Model United Nations registration" was approved at Meeting #3.',
   '00000000-0000-4000-8000-000000000602', '2026-08-24T18:05:00Z', null, null)
on conflict (id) do nothing;
