-- Pre-0031 data, applied by scripts/run-db-integrity.mjs between 0030 and 0031.
-- One shift, capacity 1, four active signups in created_at order:
--   S1 unmarked, S2 attended=true, S3 attended=false, S4 unmarked.
-- 0031 must keep S1-S3 confirmed (attendance is never discarded), raise capacity
-- to 3, and waitlist only S4.
insert into opportunity_events (id, name, created_by) values ('00000000-0000-4000-8000-0000000000e1', 'legacy-fixture', 'test');
insert into opportunities (id, title, location, starts_at, ends_at, capacity, hours_value, status, created_by, event_id)
  values ('00000000-0000-4000-8000-0000000000a1', 'legacy-overfill', 'Room 1', now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 1, 1.5, 'open', 'test', '00000000-0000-4000-8000-0000000000e1');
insert into accounts (email, name, password_hash)
  select 'legacy' || n || '@dbi.test', 'Legacy ' || n, 'x' from generate_series(1, 4) n;
insert into roster (email, student_id, first_name, last_name, grade_level, active)
  select 'legacy' || n || '@dbi.test', '9000000' || n, 'Legacy', n::text, 10, true from generate_series(1, 4) n;
insert into signups (id, opportunity_id, student_email, student_name, state, attended, created_at)
  select ('00000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-4000-8000-0000000000a1',
         'legacy' || n || '@dbi.test', 'Legacy ' || n, 'active',
         case n when 2 then true when 3 then false end, now() - interval '4 days' + n * interval '1 minute'
  from generate_series(1, 4) n;
