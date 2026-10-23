-- Deterministic synthetic fixtures for local disposable resets only. Fixed UUIDs
-- preserve foreign-key relationships across resets. Never use production data.

-- ---------------------------------------------------------------------------
-- Parent events and a recurring series must exist before their shifts.
-- ---------------------------------------------------------------------------
insert into public.opportunity_events
  (id, name, welcome_message, category, default_location, color, created_by, created_at)
values
  ('00000000-0000-4000-8000-000000000001', 'After-School Help', 'Synthetic local fixture.', 'Workroom', 'Room 803', '#a8571a', 'staff@example.test', '2026-08-20T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000004', 'Club Rush Setup', 'Synthetic local fixture.', 'Events', 'Quad', '#e8590c', 'staff@example.test', '2026-08-20T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000005', 'Poster Painting', 'Synthetic local fixture.', 'Events', 'Room 803', '#9c36b5', 'staff@example.test', '2026-08-20T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000006', 'Concessions', 'Synthetic local fixture.', 'Athletics', 'Snack Shack', '#2f9e44', 'staff@example.test', '2026-08-20T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000007', 'Dance Cleanup', 'Synthetic local fixture.', 'Events', 'Gym', '#1971c2', 'staff@example.test', '2026-08-20T09:00:00Z')
on conflict (id) do nothing;

insert into public.opportunity_series
  (id, event_id, title, description, location, start_time, duration_minutes, capacity, hours_value, bonus_hours, schedule, created_by, created_at)
values
  ('00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000001', 'After-School Help', 'Synthetic weekly workroom fixture.', 'Room 803', '15:40', 110, 8, 2, 0, '{"kind":"dates","dates":["2026-08-25","2026-08-26","2026-08-27"]}', 'staff@example.test', '2026-08-20T09:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Opportunities
-- ---------------------------------------------------------------------------
insert into public.opportunities
  (id, event_id, series_id, title, description, location, starts_at, ends_at, capacity, hours_value, color, status, created_by, created_at)
values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000051', 'After-School Help',
   'General ASB workroom help: prep for Club Rush, poster hanging, whatever the day needs. Check in with Mr. Pham when you arrive.',
   'Room 803', '2026-08-25T22:40:00Z', '2026-08-26T00:30:00Z', 8, 2, '#a8571a', 'open',
   'staff@example.test', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000051', 'After-School Help',
   'General ASB workroom help. Check in with Mr. Pham when you arrive.',
   'Room 803', '2026-08-26T22:40:00Z', '2026-08-27T00:30:00Z', 8, 2, '#a8571a', 'open',
   'staff@example.test', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000051', 'After-School Help',
   'General ASB workroom help. Check in with Mr. Pham when you arrive.',
   'Room 803', '2026-08-27T22:40:00Z', '2026-08-28T00:30:00Z', 8, 2, '#a8571a', 'open',
   'staff@example.test', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000004', null, 'Club Rush Setup',
   'Set up tables and signage for Club Rush before lunch. Report to the ASB table at the top of the quad.',
   'Quad', '2026-08-28T18:30:00Z', '2026-08-28T20:00:00Z', 12, 1.5, '#e8590c', 'open',
   'staff@example.test', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000005', null, 'Poster Painting',
   'Paint hallway posters for Homecoming week. Bring clothes you can get paint on.',
   'Room 803', '2026-09-02T22:40:00Z', '2026-09-03T00:40:00Z', 10, 2, '#9c36b5', 'open',
   'staff@example.test', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000006', null, 'Concessions',
   'Run the snack shack during the home opener. Two shifts rotate; you get a break at halftime.',
   'Snack Shack', '2026-08-29T00:00:00Z', '2026-08-29T04:00:00Z', 6, 4, '#2f9e44', 'open',
   'staff@example.test', '2026-08-20T09:00:00Z'),

  ('00000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000007', null, 'Dance Cleanup',
   'Draft — date pending facilities confirmation.',
   'Gym', '2026-09-27T05:00:00Z', '2026-09-27T07:00:00Z', 15, 2, '#1971c2', 'draft',
   'staff@example.test', '2026-08-20T09:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Accounts must precede account-bound profiles and operational fixtures.
-- These are synthetic local credentials only; no fixture password is usable.
-- ---------------------------------------------------------------------------
insert into public.accounts (email, name, password_hash, role) values
  ('alex@example.test', 'Alex Example', 'seed-not-for-login', 'student'),
  ('bailey@example.test', 'Bailey Example', 'seed-not-for-login', 'student'),
  ('casey@example.test', 'Casey Example', 'seed-not-for-login', 'student'),
  ('devan@example.test', 'Devan Example', 'seed-not-for-login', 'student'),
  ('elena@example.test', 'Elena Example', 'seed-not-for-login', 'student'),
  ('felix@example.test', 'Felix Example', 'seed-not-for-login', 'student'),
  ('gia@example.test', 'Gia Example', 'seed-not-for-login', 'student'),
  ('hugo@example.test', 'Hugo Example', 'seed-not-for-login', 'student')
on conflict (email) do nothing;

-- ---------------------------------------------------------------------------
-- Students (profile directory — account-bound local fixtures)
-- ---------------------------------------------------------------------------
-- students.email references the roster identity (migration 0030).
insert into public.roster (email, student_id, first_name, last_name, active, source) values
  ('alex@example.test', '900000001', 'Alex', 'Example', true, 'manual'),
  ('bailey@example.test', '900000002', 'Bailey', 'Example', true, 'manual'),
  ('casey@example.test', '900000003', 'Casey', 'Example', true, 'manual'),
  ('devan@example.test', '900000004', 'Devan', 'Example', true, 'manual'),
  ('elena@example.test', '900000005', 'Elena', 'Example', true, 'manual'),
  ('felix@example.test', '900000006', 'Felix', 'Example', true, 'manual'),
  ('gia@example.test', '900000007', 'Gia', 'Example', true, 'manual'),
  ('hugo@example.test', '900000008', 'Hugo', 'Example', true, 'manual')
on conflict (email) do nothing;

insert into public.students (email, name) values
  ('alex@example.test', 'Alex Example'),
  ('bailey@example.test', 'Bailey Example'),
  ('casey@example.test', 'Casey Example'),
  ('devan@example.test', 'Devan Example'),
  ('elena@example.test', 'Elena Example'),
  ('felix@example.test', 'Felix Example'),
  ('gia@example.test', 'Gia Example'),
  ('hugo@example.test', 'Hugo Example')
on conflict (email) do nothing;

-- ---------------------------------------------------------------------------
-- Signups — fills Football Game Concessions to 6 confirmed + 2 waitlist
-- (capacity 6, 8 active signups, ordered by created_at).
-- ---------------------------------------------------------------------------
insert into public.signups (id, opportunity_id, student_email, student_name, state, slot, attended, wants_reminder, created_at)
values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000006', 'alex@example.test', 'Alex Example', 'active', 'confirmed', null, true,  '2026-08-21T00:15:00Z'),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000006', 'bailey@example.test', 'Bailey Example', 'active', 'confirmed', null, false, '2026-08-21T01:15:00Z'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000006', 'casey@example.test', 'Casey Example', 'active', 'confirmed', null, true,  '2026-08-21T02:15:00Z'),
  ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-000000000006', 'devan@example.test', 'Devan Example', 'active', 'confirmed', null, false, '2026-08-21T03:15:00Z'),
  ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-000000000006', 'elena@example.test', 'Elena Example', 'active', 'confirmed', null, true,  '2026-08-21T04:15:00Z'),
  ('00000000-0000-4000-8000-000000000106', '00000000-0000-4000-8000-000000000006', 'felix@example.test', 'Felix Example', 'active', 'confirmed', null, false, '2026-08-21T05:15:00Z'),
  ('00000000-0000-4000-8000-000000000107', '00000000-0000-4000-8000-000000000006', 'gia@example.test', 'Gia Example', 'active', 'waitlist', null, true,  '2026-08-21T06:15:00Z'),
  ('00000000-0000-4000-8000-000000000108', '00000000-0000-4000-8000-000000000006', 'hugo@example.test', 'Hugo Example', 'active', 'waitlist', null, false, '2026-08-21T07:15:00Z')
on conflict (id) do nothing;

-- A couple of signups on the Tuesday shift (opportunity 0001).
insert into public.signups (id, opportunity_id, student_email, student_name, state, attended, wants_reminder, created_at)
values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000001', 'alex@example.test', 'Alex Example', 'active', null, false, '2026-08-22T16:00:00Z'),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000001', 'bailey@example.test', 'Bailey Example', 'active', null, false, '2026-08-22T16:00:00Z'),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000001', 'casey@example.test', 'Casey Example', 'active', null, false, '2026-08-22T16:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Existing earned hours so My Hours and the leaderboard have shape.
-- ---------------------------------------------------------------------------
insert into public.hours_entries (id, student_email, student_name, hours, note, source, created_by, created_at)
values
  ('00000000-0000-4000-8000-000000000301', 'alex@example.test', 'Alex Example', 6, 'Welcome Week setup', 'admin_manual', 'staff@example.test', '2026-08-15T20:00:00Z'),
  ('00000000-0000-4000-8000-000000000302', 'bailey@example.test', 'Bailey Example', 4, 'Freshman orientation', 'admin_manual', 'staff@example.test', '2026-08-15T20:00:00Z'),
  ('00000000-0000-4000-8000-000000000303', 'casey@example.test', 'Casey Example', 9.5, 'Summer inventory + orientation', 'admin_manual', 'staff@example.test', '2026-08-15T20:00:00Z'),
  ('00000000-0000-4000-8000-000000000304', 'devan@example.test', 'Devan Example', 2, 'Poster run', 'admin_manual', 'staff@example.test', '2026-08-15T20:00:00Z'),
  ('00000000-0000-4000-8000-000000000305', 'elena@example.test', 'Elena Example', 3, 'Office help', 'admin_manual', 'staff@example.test', '2026-08-15T20:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Club submissions — synthetic local fixtures only.
-- ---------------------------------------------------------------------------
insert into public.club_submissions
  (id, club_name, advisor1, president_name, president_phone, president_email, club_email, meeting_schedule, meeting_location, submitted_by, school_year, created_at)
values
  ('00000000-0000-4000-8000-000000000401', 'Example Robotics Club', 'Advisor Example', 'President Example', 'not-a-phone', 'president@example.test', 'robotics@example.test', 'Fridays at lunch', 'Room 101', 'submitter@example.test', '2026-27', '2026-08-11T07:46:17Z'),
  ('00000000-0000-4000-8000-000000000402', 'Example Art Club', 'Advisor Example', 'President Example', 'not-a-phone', 'president@example.test', 'art@example.test', 'Tuesdays at lunch', 'Room 102', 'submitter@example.test', '2026-27', '2026-08-12T07:46:17Z')
on conflict (id) do nothing;
