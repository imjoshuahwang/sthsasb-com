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
   'Room 803', '2026-08-25T22:40:00Z', '2026-09-26T00:30:00Z', 8, 2, '#a8571a', 'open',
   'phamm@esuhsd.org', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000002', 'After-School Help — Mr. Pham',
   'General ASB workroom help. Check in with Mr. Pham when you arrive.',
   'Room 803', '2026-08-26T22:40:00Z', '2026-08-27T00:30:00Z', 8, 2, '#a8571a', 'open',
   'phamm@esuhsd.org', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000003', 'After-School Help — Mr. Pham',
   'General ASB workroom help. Check in with Mr. Pham when you arrive.',
   'Room 803', '2026-08-27T22:40:00Z', '2026-08-28T00:30:00Z', 8, 2, '#a8571a', 'open',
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
-- Club submissions — the real 26-27 roster (46 rows from the district's
-- Google Form; see src/lib/data/seed/clubs.ts for sourcing). president_phone
-- and president_email are 'on file' placeholders rather than the real
-- personal numbers/emails from the sheet — see that file's header comment
-- for why. school_year + lower(club_name) is unique (migration 0006), so
-- this block can't seed two rows for the same club in the same year.
-- ---------------------------------------------------------------------------
insert into public.club_submissions
  (id, club_name, advisor1, advisor2, president_name, president_phone, president_email, club_email, social_handle, meeting_schedule, meeting_location, submitted_by, school_year, created_at)
values
  ('00000000-0000-4000-8000-000000000401', 'Santa Teresa Faith and Fellowship', 'Miriam Martinez', null, 'Gracie Hoebel', 'on file', 'on file', 'FaithandFellowshipclub@gmail.com', 'STFaithandFellowship', 'Fridays at lunch', 'miriam martinez classroom', 'kumararav6934@students.esuhsd.org', '2026-27', '2025-08-11T07:46:17Z'),
  ('00000000-0000-4000-8000-000000000402', 'Petals & Paragraphs', 'Mac Pham', null, 'Akshita Mishra(Tiya)', 'on file', 'on file', 'petalsandparagraphssths@gmail.com', '@petalsandparagraphs_sths', 'Every Tuesday at Lunch', 'Room 803, Mr. Pham''s Room', 'nguyenethan4287@students.esuhsd.org', '2026-27', '2025-07-12T14:12:42Z'),
  ('00000000-0000-4000-8000-000000000403', 'Filipino Student Union', 'Mhalou Galendez', null, 'Mike Ballesteros', 'on file', 'on file', 'sthsfsu@gmail.com', '@sths_fsu', 'Every other Fridays during Lunch', 'Rm. 511', 'kaurprabhnoor5295@students.esuhsd.org', '2026-27', '2025-08-13T15:08:54Z'),
  ('00000000-0000-4000-8000-000000000404', 'BioChemistry Club', 'Krissy Dilustro', null, 'Mike Ballesteros', 'on file', 'on file', 'sths.biochem95123@gmail.com', 'sths.biochem', 'Every other Thursday during Lunch', 'Room 476', 'vucatherine3281@students.esuhsd.org', '2026-27', '2025-08-01T07:04:44Z'),
  ('00000000-0000-4000-8000-000000000405', 'Physics Club', 'Michelle Melby', null, 'Chithruby Jambunathan', 'on file', 'on file', 'physics-club@students.esuhsd.org', 'sths_physicsclub', 'Mondays at lunch, Wednesdays at break, one more meeting TBD', '412 and X101', 'tiyamishra0505@gmail.com', '2026-27', '2025-08-19T16:33:45Z'),
  ('00000000-0000-4000-8000-000000000406', 'Programming and Computing Club', 'Ms. Krempasky', null, 'Huaite Shih (Albert)', 'on file', 'on file', 'sths.cscc@gmail.com', 'sths.cscc', 'Friday Lunch, TBD', 'Ms.Krempasky''s Room 509', 'taliyah.weisz@gmail.com', '2026-27', '2025-08-18T15:11:12Z'),
  ('00000000-0000-4000-8000-000000000407', 'Spirit Leaders', 'Krist Mercurio', 'Andrea Martinez', 'Katie Vaughn', 'on file', 'on file', 'mercurio1217@aol.com', 'sths_spirit', 'monday 530 pmbi weekly', 'mpr', 'sthsbusinessclub@gmail.com', '2026-27', '2025-08-13T21:11:06Z'),
  ('00000000-0000-4000-8000-000000000408', 'Tri-M Honors Music Society', 'Kenneth Williams', null, 'Hayoung Sara Vac', 'on file', 'on file', null, null, 'Fridays at lunch and after school', 'room 600 (band)', 'sthscelebrandolatinx@gmail.com', '2026-27', '2025-07-27T11:59:26Z'),
  ('00000000-0000-4000-8000-000000000409', 'Ridgeline Literary Magazine', 'David Kenigsberg', null, 'Ella Marcellana', 'on file', 'on file', 'sths.ridgeline@gmail.com', 'sths.ridgelinelitmag', 'Every other Wednesday, during lunch', 'Room 313', 'cherishthechildrenorganization@gmail.com', '2026-27', '2025-07-23T22:44:07Z'),
  ('00000000-0000-4000-8000-000000000410', 'Muslim Student Association (MSA)', 'Jayson Chang', null, 'Jenna Elayyan', 'on file', 'on file', 'sthsmsaa@gmail.com', 'sthsmsa', 'Every other Friday at break', 'Room 201', 'sthsco.26@gmail.com', '2026-27', '2025-07-13T15:31:31Z'),
  ('00000000-0000-4000-8000-000000000411', 'UNICEF', 'Gary Lum', null, 'Kylie Nguyen', 'on file', 'on file', 'unicefsths@gmail.com', 'sthsunicef', 'Every other Monday during first break', 'Room 206', 'sthsco27@gmail.com', '2026-27', '2025-08-14T21:07:20Z'),
  ('00000000-0000-4000-8000-000000000412', 'Business Club', 'Jayson Chang', null, 'Lenny Kim', 'on file', 'on file', 'sthsbusinessclub@gmail.com', 'Sthsbusinessclub', 'Thursday & Lunch', 'Room 201, Jayson Chang', 'sthsco28@gmail.com', '2026-27', '2025-08-03T20:18:45Z'),
  ('00000000-0000-4000-8000-000000000413', 'Cherish the Children Organization', 'Huy Nguyen', null, 'Kenzie Huynh', 'on file', 'on file', 'cherishthechildrenorganization@gmail.com', '@sths.ctco', 'Every Thursday during lunch break', 'Room 510', 'tricoliabigail6579@students.esuhsd.org', '2026-27', '2025-08-14T14:22:20Z'),
  ('00000000-0000-4000-8000-000000000414', 'Earth2ST', 'Jayson Chang', null, 'Brianna Nguyen', 'on file', 'on file', 'Earth2santateresa@gmail.com', 'Instagram: @earth2st', 'Wednesday Break every other week', 'Room 201', 'khayonahida1863@students.esuhsd.org', '2026-27', '2025-08-21T22:19:51Z'),
  ('00000000-0000-4000-8000-000000000415', 'Dentistry Club', 'Ms. Osdras', null, 'Drew Holley', 'on file', 'on file', 'sths.dentistry@gmail.com', '@sths.dentistry', 'Every other Thursday at lunch', 'Room 406', 'santateresacshs@gmail.com', '2026-27', '2025-07-12T15:12:20Z'),
  ('00000000-0000-4000-8000-000000000416', 'FRC Team 2643 Dark Matter', 'Kamini Mehta', null, 'Alexander Dang', 'on file', 'on file', 'team2643@gmail.com', '@sthsrobotics', '3:45 PM - 6:00 PM (Monday), 3:00 PM - 6:00 PM (Wednesday)', 'X101', 'puranikstuti9372@students.esuhsd.org', '2026-27', '2025-08-04T11:28:49Z'),
  ('00000000-0000-4000-8000-000000000417', 'Maker + Engineering Club', 'Mr. Romero', null, 'Adalynn Le', 'on file', 'on file', 'sthsmakerclub@gmail.com', '@sthsmakerclub', 'Tuesdays at Lunch', 'Rm 512', 'patelnikhil6385@students.esuhsd.org', '2026-27', '2025-08-04T12:19:14Z'),
  ('00000000-0000-4000-8000-000000000418', 'Medical Club', 'Jayson Chang', null, 'Haeun Byun', 'on file', 'on file', 'sthsmedicalclub@gmail.com', '@sthsmedicalclub on instagram', 'every other thursday during first break', 'rm 201 (mr chang)', 'santateresacyber@gmail.com', '2026-27', '2025-08-21T19:06:41Z'),
  ('00000000-0000-4000-8000-000000000419', 'Goalball Club', 'Bill Schaefer', null, 'Tristin Chen', 'on file', 'on file', null, null, 'Monthly during lunch', 'MPR or Open Classroom', 'carrmadalynn8326@students.esuhsd.org', '2026-27', '2025-10-29T12:36:38Z'),
  ('00000000-0000-4000-8000-000000000420', 'Women In STEM', 'Kerry Krempasky', null, 'Saranya Sircar', 'on file', 'on file', 'sthswomeninstem@gmail.com', 'STHSWomenInSTEM', 'General meetings start every Friday right after school at 3:05', 'Room 509', 'sths.dentistry@gmail.com', '2026-27', '2025-08-17T18:19:54Z'),
  ('00000000-0000-4000-8000-000000000421', 'Santa Teresa High School Cycling Club', 'Mrs. Cefalu', null, 'Ryan Chiang / Ryan Fung', 'on file', 'on file', 'sthsroadcycling@gmail.com', 'Ryan Fung', 'Tuesday Lunches', 'Mrs. Cefalu''s room 216', 'joglekararya3286@students.esuhsd.org', '2026-27', '2025-07-18T13:21:42Z'),
  ('00000000-0000-4000-8000-000000000422', 'Celebrando Latinx', 'Marisol Reyes', 'Giselle Martinez', 'Emily Tran & Valentina Hernandez', 'on file', 'on file', 'sthscelebrandolatinx@gmail.com', 'Instagram: Latinxsths', 'first Thursday & third thursday of the month. Once during break and once during lunch.', 'room 524', 'gabrielcombellas@gmail.com', '2026-27', '2025-07-07T14:54:33Z'),
  ('00000000-0000-4000-8000-000000000423', 'Traditional Competitive Cheer', 'Kristi Mercurio', 'Andrea Martinez', 'Nevay Lua', 'on file', 'on file', 'mercuriok@esuhsd.org', 'sths_spirit', 'Mondays at 7pm', 'Mat Room', 'amyedmama@gmail.com', '2026-27', '2025-07-18T03:03:02Z'),
  ('00000000-0000-4000-8000-000000000424', 'Veteranarian Club', 'Christine Szelong', null, 'Rithika Raj Aramkuni', 'on file', 'on file', 'sthsveteranarianclub@gmail.com', 'https://www.instagram.com/sthsveteranarianclub/', 'Wednesdays at Lunch', '401', 'alexducanhdang@gmail.com', '2026-27', '2025-07-16T04:45:19Z'),
  ('00000000-0000-4000-8000-000000000425', 'Santa Teresa to Seoul (STS)', 'Gary Lum', null, 'Audrey Lenguyen, Payton Himan', 'on file', 'on file', 'santateresa2seoul@gmail.com', '@stsdanceteam on Instagram and TikTok, STS K-Pop Dance Team on YouTube', 'Tuesdays during lunch', 'Room 206', 'sthsasb@gmail.com', '2026-27', '2025-09-22T13:10:27Z'),
  ('00000000-0000-4000-8000-000000000426', 'Drama', 'Bryan Reed', null, 'Enupheya Sherman', 'on file', 'on file', 'Sthsdramadepartment@gmail.com', 'sthsdramadepartment , sthsmusicaltheater', 'Tuesdays during Lunch', 'Theater', 'hulsegavin9007@students.esuhsd.org', '2026-27', '2025-10-14T12:25:07Z'),
  ('00000000-0000-4000-8000-000000000427', 'Speech & Debate Team', 'Jason Chang', null, 'Shrey Gor, Manuel Searcy', 'on file', 'on file', null, 'Instagram: sths.snd', 'Wednesdays from 3:00-4:30', 'Room 201.', 'searcymanuel3485@students.esuhsd.org', '2026-27', '2026-08-22T15:12:55Z'),
  ('00000000-0000-4000-8000-000000000428', 'Santa Teresa People First Initiative', 'Brendan O''Connor', null, 'Ian Canales', 'on file', 'on file', 'stpublicaid@gmail.com', 'IG: @the.people.first.initiative', 'Tuesdays @ Lunch', 'Room 525', 'langekathleen5855@students.esuhsd.org', '2026-27', '2025-09-17T18:19:40Z'),
  ('00000000-0000-4000-8000-000000000429', 'Interact', 'Oscar Alfaro', null, 'Anella Cornado', 'on file', 'on file', 'interactofst@gmail.com', 'sths.interact', 'Mondays during Lunch Break', 'MPR', 'madisonmatsui@gmail.com', '2026-27', '2025-07-15T17:00:56Z'),
  ('00000000-0000-4000-8000-000000000430', 'California Scholarship Federation (CSF)', 'Mr. Phipps', null, 'Suhana Bordia', 'on file', 'on file', 'sthscsf@gmail.com', '@sthscsf', 'Every other Tuesday at 1st break', 'Room 217', 'panovkatia@gmail.com', '2026-27', '2025-07-27T12:13:22Z'),
  ('00000000-0000-4000-8000-000000000431', 'National Honors Society (NHS)', 'Channy Cornejo', null, 'Prabhnoor Kaur', 'on file', 'on file', 'santateresanhs@gmail.com', '@st.nhs', 'Every Tuesday during Lunch', 'MPR or Ms. Cornejo''s Room 1302 (depending on availability)', 'kaylahuynh13@gmail.com', '2026-27', '2025-07-02T22:06:19Z'),
  ('00000000-0000-4000-8000-000000000432', 'American Red Cross', 'Christine Szelong', null, 'Prabhnoor Kaur, Stuti Puranik', 'on file', 'on file', null, '@sthsredcross', 'Every other Monday at Break', 'Ms. Szelong''s Room 401', 'nguyenmaggie0681@students.esuhsd.org', '2026-27', '2025-07-18T14:13:42Z'),
  ('00000000-0000-4000-8000-000000000433', 'Hands-on Healthcare', 'Mr. Ryan', null, 'Madison Matsui & Riya Mohari', 'on file', 'on file', 'hohc.sths@gmail.com', 'sths.hohc', 'Every other Wednesday @ lunch', 'Room 413', 'matsuimadison5498@students.esuhsd.org', '2026-27', '2026-08-17T12:38:19Z'),
  ('00000000-0000-4000-8000-000000000434', 'HSAFP', 'Sara Bourbour', null, 'Sieun Kwon', 'on file', 'on file', 'kwonsieun9470@students.esuhsd.org', '@sthsHSAFP', 'Thursday Lunch', '402', 'bourbours@esuhsd.org', '2026-27', '2026-08-19T15:45:19Z'),
  ('00000000-0000-4000-8000-000000000435', 'Reading Club', 'Christine Szelong', null, 'Manuel Searcy', 'on file', 'on file', null, null, 'Every Thursday during lunch.', 'Room 401.', 'searcymanuel3485@students.esuhsd.org', '2026-27', '2026-08-19T19:57:44Z'),
  ('00000000-0000-4000-8000-000000000436', 'EconVenture', 'Mr. Niazmand', 'Mr. Jayson Chang', 'Siyan Mu', 'on file', 'on file', 'musiyan1351@students.esuhsd.org', 'econventure.sths (Instagram)', 'Tuesdays at Lunch or Wednesdays at Lunch', 'Mr. Niazmand''s room (505, Tuesdays) or Mr. Chang''s room (201, Wednesdays)', 'musiyan1351@students.esuhsd.org', '2026-27', '2026-08-20T12:00:45Z'),
  ('00000000-0000-4000-8000-000000000437', 'Model United Nations', 'Bryan Phipps', 'Nicohle Boye-Doe', 'Siyan Mu', 'on file', 'on file', 'sg@scvmun.com', 'stmun.irc (Instagram)', 'Wednesdays after school 3 to 5 PM, Thursdays at lunch.', 'Mr. Phipps'' room (217) and Ms. Wilson''s room (218)', 'musiyan1351@students.esuhsd.org', '2026-27', '2026-08-20T12:27:59Z'),
  ('00000000-0000-4000-8000-000000000438', 'History Club', 'Bryan Phipps', 'Scott Young', 'Siyan Mu', 'on file', 'on file', 'musiyan1351@students.esuhsd.org', null, 'Every second Monday after 7th period', 'Mr. Phipps'' room (217)', 'musiyan1351@students.esuhsd.org', '2026-27', '2026-08-20T12:29:12Z'),
  ('00000000-0000-4000-8000-000000000439', 'STHS Book Club', 'Benjamin Chang', null, 'Isabella Wong', 'on file', 'on file', 'mercialesjulian8425@students.esuhsd.org', 'sths_bookclub (Instagram)', 'Every Tuesday during lunch', 'Library', 'wongisabella8600@students.esuhsd.org', '2026-27', '2026-08-20T13:46:27Z'),
  ('00000000-0000-4000-8000-000000000440', 'Biocritters', 'Brendan O’Conner', null, 'Amaris Balandra', 'on file', 'on file', 'biocrittersst@gmail.com', 'sths.biocritters (Instagram)', 'Every other Wednesday at lunch', 'Room 525', 'tonibalan22@gmail.com', '2026-27', '2026-08-21T18:26:14Z'),
  ('00000000-0000-4000-8000-000000000441', 'Arts N Crafts', 'Autumn Juhl', null, 'Kayla Nguyen, Sunny Liu', 'on file', 'on file', 'artclubsths@gmail.com', '@sthsartncraft', 'Every other Thursday at Lunch', 'Room 105', 'caoemily6779@students.esuhsd.org', '2026-27', '2026-08-21T18:39:32Z'),
  ('00000000-0000-4000-8000-000000000442', 'Saintly Magazine', 'Brendan O’Connor', null, 'Kayla Nguyen', 'on file', 'on file', 'thesaintlymagazine@gmail.com', '@saintlymagazine', 'Tuesdays at first break; monthly', 'Room 302', '1kaylakoala1@gmail.com', '2026-27', '2026-08-22T01:38:34Z'),
  ('00000000-0000-4000-8000-000000000443', 'Women Empowerment Club', 'Jayson Chang', null, 'Ajooni Mendenhall', 'on file', 'on file', 'sthsweclub@gmail.com', 'Instagram: womenempowerment.sths', 'Every other Friday at Lunch', 'Mr. Chang''s Room 201', 'sthsweclub@gmail.com', '2026-27', '2026-08-22T17:24:17Z'),
  ('00000000-0000-4000-8000-000000000444', 'Aerospace and Rocketry club', 'Ms. Krempasky', null, 'Arav Kumar', 'on file', 'on file', 'arav13579kumar@gmail.com', '@sthsaerospace', 'Wednesday every week from 3 to 3:30', 'Room 503', 'arav13579kumar@gmail.com', '2026-27', '2026-08-24T10:31:31Z'),
  ('00000000-0000-4000-8000-000000000445', 'CyberPatriot', 'Kerry Krempasky', null, 'Ethan Nguyen', 'on file', 'on file', 'santateresacyber@gmail.com', 'sths.cyberpatriot', 'Tuesdays during 1st break', 'Mrs. K''s room 503', 'nguyenethan4287@students.esuhsd.org', '2026-27', '2026-08-24T16:32:04Z'),
  ('00000000-0000-4000-8000-000000000446', 'D&D Club', 'Ms. Melby', 'Ms. Oing', 'Madalynn R. Carr', 'on file', 'on file', 'sthsdndclub@gmail.com', 'stdndofficial', 'We plan to meet every week on Fridays at lunch, and starting in late October/early November offering optional after school meetings from 4:00 to 6:30', 'Room 315', 'sthsdndclub@gmail.com', '2026-27', '2026-08-24T16:52:13Z')
on conflict (id) do nothing;
