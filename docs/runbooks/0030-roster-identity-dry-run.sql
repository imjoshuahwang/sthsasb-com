-- 0030 roster identity: READ-ONLY dry run. Run on prod BEFORE applying 0030.
-- Writes nothing (selects only). Paste into the Supabase SQL editor and read
-- each result set; 0030 is safe to apply when sections 2 to 4 show no rows
-- you cannot explain, and section 5 matches what you expect.
-- "Known" means: the lower/trimmed email is on the roster or in accounts.

-- 1. Per child table: rows, distinct emails, and how many emails are unknown
--    (not on the roster and not an account). 0030 gives each one an inactive
--    BF- placeholder roster row, so unknown is expected, but eyeball it.
with child as (
  select 'students' as tbl, email as e from public.students
  union all select 'signups', student_email from public.signups
  union all select 'hours_entries', student_email from public.hours_entries
  union all select 'hours_requests', student_email from public.hours_requests
  union all select 'student_messages', student_email from public.student_messages
)
select c.tbl,
       count(*) as rows,
       count(distinct lower(btrim(c.e))) as distinct_emails,
       count(distinct lower(btrim(c.e))) filter (where not exists (
         select 1 from public.roster r where r.email = lower(btrim(c.e)))) as not_on_roster,
       count(distinct lower(btrim(c.e))) filter (where not exists (
         select 1 from public.roster r where r.email = lower(btrim(c.e)))
         and not exists (select 1 from public.accounts a where a.email = lower(btrim(c.e)))) as orphan_no_account
from child c group by c.tbl order by c.tbl;

-- 2. Child emails that are mixed case or have stray whitespace (0030 rewrites
--    these to lower/trimmed).
with child as (
  select 'students' as tbl, email as e from public.students
  union all select 'signups', student_email from public.signups
  union all select 'hours_entries', student_email from public.hours_entries
  union all select 'hours_requests', student_email from public.hours_requests
  union all select 'student_messages', student_email from public.student_messages
)
select tbl, e as email_as_stored, lower(btrim(e)) as becomes, count(*) as rows
from child where e <> lower(btrim(e))
group by tbl, e order by tbl, e;

-- 3. Case collisions: the same person under two spellings. For students
--    (primary key) and signups (one active signup per opportunity) the rewrite
--    would hit a unique key; 0030 skips those with a NOTICE and the foreign key
--    then fails loudly. Resolve every row here by hand first.
select 'students' as tbl, lower(btrim(email)) as email, array_agg(email) as spellings
from public.students group by lower(btrim(email)) having count(distinct email) > 1
union all
select 'signups', lower(btrim(student_email)) || ' / ' || opportunity_id::text, array_agg(student_email)
from public.signups where state = 'active'
group by lower(btrim(student_email)), opportunity_id having count(*) > 1
union all
select 'roster', lower(btrim(email)), array_agg(email)
from public.roster group by lower(btrim(email)) having count(*) > 1
union all
select 'accounts', lower(btrim(email)), array_agg(email)
from public.accounts group by lower(btrim(email)) having count(*) > 1;

-- 4a. Roster rows that violate the new student_id rule (5 to 9 digits).
select email, student_id from public.roster where student_id !~ '^[0-9]{5,9}$' order by email;

-- 4b. Roster rows whose email is not lower/trimmed.
select email from public.roster where email <> lower(btrim(email)) order by email;

-- 4c. Duplicate student IDs on the roster (the unique index would be skipped).
select student_id, array_agg(email) as emails from public.roster
group by student_id having count(*) > 1;

-- 4d. Student accounts missing from the roster (0030 backfills them, source
--     'backfill'; a student ID from their profile is kept when it is 5 to 9
--     digits and unique, otherwise a BF- placeholder is used).
select a.email, a.name, a.status, s.student_id as profile_student_id,
       (s.student_id ~ '^[0-9]{5,9}$') as profile_id_usable
from public.accounts a
left join public.students s on s.email = a.email
where a.role = 'student' and not exists (select 1 from public.roster r where r.email = lower(btrim(a.email)))
order by a.email;

-- 4e. Profile student IDs shared by several student accounts (first by email
--     keeps the real ID, the rest get BF- placeholders).
select s.student_id, array_agg(s.email order by s.email) as emails
from public.students s join public.accounts a on a.email = s.email and a.role = 'student'
where s.student_id ~ '^[0-9]{5,9}$'
group by s.student_id having count(*) > 1;

-- 5. Expected backfill, matching the NOTICE 0030 prints:
--    "N rows from student accounts, M from child tables".
select
  (select count(*) from public.accounts a
     where a.role = 'student'
       and not exists (select 1 from public.roster r where r.email = lower(btrim(a.email)))) as expected_from_accounts,
  (select count(*) from (
     select lower(btrim(email)) as e from public.students
     union select lower(btrim(student_email)) from public.signups
     union select lower(btrim(student_email)) from public.hours_entries
     union select lower(btrim(student_email)) from public.hours_requests
     union select lower(btrim(student_email)) from public.student_messages) c
   where c.e is not null and c.e <> ''
     and not exists (select 1 from public.roster r where r.email = c.e)
     and not exists (select 1 from public.accounts a where a.role = 'student' and lower(btrim(a.email)) = c.e)) as expected_from_children,
  (select count(*) from public.roster) as roster_rows_now;
