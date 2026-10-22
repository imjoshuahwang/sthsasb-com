-- Roster becomes the identity table (#141, epic #139, design s5).
-- Josh applies this by hand in a quiet window (never during a signup drop).
-- Idempotent: every step guards itself, so a second run changes nothing.
-- Run docs/runbooks/0030-roster-identity-dry-run.sql first.
--
-- Rollback: re-add the five 0022 *_account_fkey constraints NOT VALID, restore
-- the 0022 permanently_delete_student body, drop the five *_roster_fkey
-- constraints. The roster columns are additive and can stay.

-- ---------------------------------------------------------------------------
-- a. Columns, roster_imports, checks
-- ---------------------------------------------------------------------------
create table if not exists public.roster_imports (
  id         uuid primary key default gen_random_uuid(),
  actor      text,
  file_name  text,
  counts     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.roster_imports enable row level security;
revoke all on public.roster_imports from public, anon, authenticated;
grant select, insert, update, delete on public.roster_imports to service_role;

alter table public.roster
  add column if not exists first_name     text,
  add column if not exists last_name      text,
  add column if not exists preferred_name text,
  add column if not exists grade_level    smallint,
  add column if not exists active         boolean not null default true,
  add column if not exists source         text not null default 'csv',
  add column if not exists import_batch   uuid references public.roster_imports (id) on delete set null,
  add column if not exists updated_at     timestamptz not null default now();

alter table public.roster
  add column if not exists display_name text generated always as (
    coalesce(nullif(btrim(preferred_name), ''), first_name) || ' ' || last_name
  ) stored;

drop trigger if exists roster_set_updated_at on public.roster;
create trigger roster_set_updated_at before update on public.roster
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- b. Backfill. Accounts first (real names), then every email any child table
--    already references so the new foreign keys can validate.
-- ---------------------------------------------------------------------------
do $$
declare
  n_named int; n_accounts int; n_children int; n_fix int;
begin
  -- Case-fold existing roster emails where that cannot collide.
  update public.roster r set email = lower(btrim(r.email))
  where r.email <> lower(btrim(r.email))
    and not exists (select 1 from public.roster o where o.email = lower(btrim(r.email)));

  -- Student accounts. A real 5-9 digit student ID from the profile is kept
  -- (first owner wins); everyone else gets a unique BF- placeholder.
  with acct as (
    select lower(btrim(a.email)) as email, btrim(a.name) as name, a.status,
           s.grade_level,
           case when s.student_id ~ '^[0-9]{5,9}$' then s.student_id end as sid
    from public.accounts a
    left join public.students s on s.email = a.email
    where a.role = 'student'
  ), ranked as (
    select acct.*, row_number() over (partition by sid order by email) as rn from acct
  )
  insert into public.roster (email, student_id, first_name, last_name, grade_level, active, source)
  select r.email,
         case when r.sid is not null and r.rn = 1
                   and not exists (select 1 from public.roster x where x.student_id = r.sid)
              then r.sid else 'BF-' || md5(r.email) end,
         coalesce(nullif(split_part(r.name, ' ', 1), ''), split_part(r.email, '@', 1)),
         coalesce(nullif(btrim(substr(r.name, length(split_part(r.name, ' ', 1)) + 1)), ''), '-'),
         r.grade_level, coalesce(r.status = 'active', false), 'backfill'
  from ranked r
  on conflict (email) do nothing;
  get diagnostics n_accounts = row_count;

  -- Every distinct child email not on the roster yet: inactive placeholders.
  with child as (
    select lower(btrim(email)) as email from public.students
    union select lower(btrim(student_email)) from public.signups
    union select lower(btrim(student_email)) from public.hours_entries
    union select lower(btrim(student_email)) from public.hours_requests
    union select lower(btrim(student_email)) from public.student_messages
  )
  insert into public.roster (email, student_id, first_name, last_name, active, source)
  select c.email, 'BF-' || md5(c.email), split_part(c.email, '@', 1), '-', false, 'backfill'
  from child c
  where c.email is not null and c.email <> ''
  on conflict (email) do nothing;
  get diagnostics n_children = row_count;

  -- Rows left over from 0028 that have an ID but no name yet.
  update public.roster r set
    first_name = coalesce(r.first_name, nullif(split_part(btrim(a.name), ' ', 1), ''), split_part(r.email, '@', 1)),
    last_name  = coalesce(r.last_name,
                   nullif(btrim(substr(btrim(a.name), length(split_part(btrim(a.name), ' ', 1)) + 1)), ''), '-')
  from (select r2.email, (select name from public.accounts where email = r2.email) as name
        from public.roster r2 where r2.first_name is null or r2.last_name is null) a
  where r.email = a.email and (r.first_name is null or r.last_name is null);
  get diagnostics n_named = row_count;

  raise notice '0030 backfill: % rows from student accounts, % from child tables, % existing rows named',
    n_accounts, n_children, n_named;

  -- Checks go in NOT VALID (enforced for new and changed rows at once) and are
  -- validated only when nothing violates them; otherwise report the count.
  if not exists (select 1 from pg_constraint where conrelid = 'public.roster'::regclass and conname = 'roster_email_normalized_check') then
    alter table public.roster add constraint roster_email_normalized_check
      check (email = lower(btrim(email))) not valid;
  end if;
  select count(*) into n_fix from public.roster where email <> lower(btrim(email));
  if n_fix = 0 then alter table public.roster validate constraint roster_email_normalized_check;
  else raise notice '0030: % roster emails are not lower/trimmed; check left NOT VALID', n_fix; end if;

  if not exists (select 1 from pg_constraint where conrelid = 'public.roster'::regclass and conname = 'roster_student_id_check') then
    alter table public.roster add constraint roster_student_id_check
      check (student_id ~ '^[0-9]{5,9}$' or (source = 'backfill' and student_id like 'BF-%')) not valid;
  end if;
  select count(*) into n_fix from public.roster
    where not (student_id ~ '^[0-9]{5,9}$' or (source = 'backfill' and student_id like 'BF-%'));
  if n_fix = 0 then alter table public.roster validate constraint roster_student_id_check;
  else raise notice '0030: % roster student IDs break the 5-9 digit rule; check left NOT VALID', n_fix; end if;

  if not exists (select 1 from pg_constraint where conrelid = 'public.roster'::regclass and conname = 'roster_grade_level_check') then
    alter table public.roster add constraint roster_grade_level_check
      check (grade_level is null or grade_level between 9 and 12) not valid;
  end if;
  select count(*) into n_fix from public.roster where grade_level is not null and grade_level not between 9 and 12;
  if n_fix = 0 then alter table public.roster validate constraint roster_grade_level_check;
  else raise notice '0030: % roster grade levels outside 9-12; check left NOT VALID', n_fix; end if;

  if not exists (select 1 from pg_constraint where conrelid = 'public.roster'::regclass and conname = 'roster_source_check') then
    alter table public.roster add constraint roster_source_check
      check (source in ('csv', 'backfill', 'manual'));
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- c. Lower/trim child emails. Collisions (the lowercase twin already holds the
--    same unique key) are skipped with a NOTICE rather than merged silently:
--    the foreign key below then fails loudly on the leftover row and Josh
--    resolves it by hand using the dry-run script.
-- ---------------------------------------------------------------------------
do $$
declare
  t record; e record; n int := 0; skipped int := 0;
begin
  -- The 0022 accounts foreign keys must go first: they still check every
  -- UPDATE, so lowercasing an orphan email (no account) would be rejected.
  for t in select * from (values
    ('students', 'students_email_account_fkey'), ('signups', 'signups_student_email_account_fkey'),
    ('hours_entries', 'hours_entries_student_email_account_fkey'),
    ('hours_requests', 'hours_requests_student_email_account_fkey'),
    ('student_messages', 'student_messages_student_email_account_fkey')) as v(tbl, fk)
  loop
    execute format('alter table public.%I drop constraint if exists %I', t.tbl, t.fk);
  end loop;

  for t in select * from (values
    ('students', 'email'), ('signups', 'student_email'), ('hours_entries', 'student_email'),
    ('hours_requests', 'student_email'), ('student_messages', 'student_email')) as v(tbl, col)
  loop
    for e in execute format(
      'select distinct %1$I as email from public.%2$I where %1$I <> lower(btrim(%1$I))', t.col, t.tbl)
    loop
      begin
        execute format('update public.%2$I set %1$I = lower(btrim(%1$I)) where %1$I = $1', t.col, t.tbl) using e.email;
        n := n + 1;
      exception when unique_violation or exclusion_violation then
        skipped := skipped + 1;
        raise notice '0030: % has % colliding with its lowercase twin; left as is', t.tbl, e.email;
      end;
    end loop;
  end loop;
  raise notice '0030: normalized % child emails, skipped % collisions', n, skipped;
end
$$;

-- ---------------------------------------------------------------------------
-- d. Child -> roster foreign keys, NOT VALID then VALIDATE.
-- e. Drop the five 0022 accounts foreign keys in the same migration.
-- ---------------------------------------------------------------------------
do $$
declare t record;
begin
  for t in select * from (values
    ('students', 'email', 'students_email_roster_fkey', 'students_email_account_fkey'),
    ('signups', 'student_email', 'signups_student_email_roster_fkey', 'signups_student_email_account_fkey'),
    ('hours_entries', 'student_email', 'hours_entries_student_email_roster_fkey', 'hours_entries_student_email_account_fkey'),
    ('hours_requests', 'student_email', 'hours_requests_student_email_roster_fkey', 'hours_requests_student_email_account_fkey'),
    ('student_messages', 'student_email', 'student_messages_student_email_roster_fkey', 'student_messages_student_email_account_fkey')
  ) as v(tbl, col, new_fk, old_fk)
  loop
    if not exists (select 1 from pg_constraint where conname = t.new_fk and conrelid = ('public.' || t.tbl)::regclass) then
      execute format(
        'alter table public.%I add constraint %I foreign key (%I) references public.roster (email) on update cascade on delete restrict not valid',
        t.tbl, t.new_fk, t.col);
    end if;
    execute format('alter table public.%I validate constraint %I', t.tbl, t.new_fk);
    execute format('alter table public.%I drop constraint if exists %I', t.tbl, t.old_fk);
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- g. Not null names, unique student_id, indexes
-- ---------------------------------------------------------------------------
alter table public.roster alter column first_name set not null;
alter table public.roster alter column last_name set not null;

do $$
declare n_dup int;
begin
  select count(*) into n_dup from (
    select student_id from public.roster group by student_id having count(*) > 1) d;
  if n_dup = 0 then
    create unique index if not exists roster_student_id_key on public.roster (student_id);
  else
    raise notice '0030: % duplicate student IDs on the roster; unique index not created', n_dup;
  end if;
end
$$;

create index if not exists roster_active_grade_idx on public.roster (active, grade_level);
create index if not exists roster_last_first_idx on public.roster (lower(last_name), first_name);

-- ---------------------------------------------------------------------------
-- f. permanently_delete_student: the roster row is now the lock and the root.
--    ON DELETE RESTRICT makes a child table this function forgot fail loudly.
-- ---------------------------------------------------------------------------
create or replace function public.permanently_delete_student(
  p_email text,
  p_actor text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_email text := lower(btrim(p_email));
  v_signup_ids uuid[];
  v_request_ids uuid[];
  v_hour_ids uuid[];
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);

  -- Lock the parent before taking child snapshots: a concurrent child write
  -- holds a key-share lock on this row, so it finishes first or waits and then
  -- fails its foreign-key check.
  perform 1 from public.roster where email = v_email for update;
  if not found then
    raise exception 'No student found for that email.' using errcode = 'GZ009';
  end if;
  perform set_config('gatsby.purge', 'on', true);

  select coalesce(array_agg(id), '{}'::uuid[]) into v_signup_ids
  from public.signups where student_email = v_email;
  select coalesce(array_agg(id), '{}'::uuid[]) into v_request_ids
  from public.hours_requests where student_email = v_email;
  select coalesce(array_agg(id), '{}'::uuid[]) into v_hour_ids
  from public.hours_entries where student_email = v_email;

  delete from public.triage_history
  where card_id in (select 'att:' || id::text from unnest(v_signup_ids) as ids(id))
     or card_id in (select 'hoursreq:' || id::text from unnest(v_request_ids) as ids(id));
  delete from public.triage_decisions
  where card_id in (select 'att:' || id::text from unnest(v_signup_ids) as ids(id))
     or card_id in (select 'hoursreq:' || id::text from unnest(v_request_ids) as ids(id));
  delete from public.triage_snoozes
  where card_id in (select 'att:' || id::text from unnest(v_signup_ids) as ids(id))
     or card_id in (select 'hoursreq:' || id::text from unnest(v_request_ids) as ids(id));

  delete from public.student_messages where student_email = v_email;
  delete from public.hours_entries where student_email = v_email;
  delete from public.hours_requests where student_email = v_email;
  delete from public.signups where student_email = v_email;
  delete from public.students where email = v_email;
  delete from public.accounts where email = v_email;
  delete from public.roster where email = v_email;

  delete from public.audit_log
  where actor = v_email
     or entity_id = v_email
     or entity_id in (select id::text from unnest(v_signup_ids) as ids(id))
     or entity_id in (select id::text from unnest(v_request_ids) as ids(id))
     or entity_id in (select id::text from unnest(v_hour_ids) as ids(id));
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'student.permanently_deleted', 'student', 'permanently-deleted',
    'A student record was permanently deleted');
end;
$$;

alter function public.permanently_delete_student(text, text) owner to postgres;
revoke all on function public.permanently_delete_student(text, text) from public, anon, authenticated;
grant execute on function public.permanently_delete_student(text, text) to service_role;

-- ---------------------------------------------------------------------------
-- h. upsert_roster_batch: dry run / commit for a roster file.
--    Row keys: email, student_id, first_name, last_name, preferred_name, grade_level.
--    Returns {new, changed, unchanged, deactivated, bad, hash}. Commit needs the
--    hash from the dry run (GZ007 if the roster moved since). Nothing is deleted.
-- ---------------------------------------------------------------------------
create or replace function public.upsert_roster_batch(
  p_rows jsonb,
  p_dry_run boolean,
  p_actor text,
  p_file_name text,
  p_diff_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_domain text := 'students.esuhsd.org';  -- the app's studentDomain() default
  v_stage jsonb; v_work jsonb;
  v_new jsonb; v_changed jsonb; v_unchanged int; v_deact jsonb; v_bad jsonb;
  v_diff jsonb; v_hash text; v_batch uuid; v_counts jsonb;
begin
  perform set_config('gatsby.actor', coalesce(p_actor, ''), true);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or p_dry_run is null then
    raise exception 'That file did not look like a roster.' using errcode = 'GZ011';
  end if;
  if jsonb_array_length(p_rows) = 0 then
    raise exception 'That file has no students in it.' using errcode = 'GZ011';
  end if;

  perform pg_advisory_xact_lock(hashtext('roster_import'));

  -- School domain: app_settings when that table exists, else the default above.
  if to_regclass('public.app_settings') is not null then
    begin
      execute 'select student_email_domain from public.app_settings limit 1' into v_domain;
    exception when others then null;
    end;
    v_domain := coalesce(nullif(btrim(v_domain), ''), 'students.esuhsd.org');
  end if;

  with raw as (
    select r.ordinality::int as ord,
           lower(btrim(r.email)) as email, btrim(r.student_id) as student_id,
           btrim(r.first_name) as first_name, btrim(r.last_name) as last_name,
           nullif(btrim(r.preferred_name), '') as preferred_name, btrim(r.grade_level) as grade_text
    from rows from (jsonb_to_recordset(p_rows) as (
      email text, student_id text, first_name text, last_name text, preferred_name text, grade_level text
    )) with ordinality as r
  ), checked as (
    select raw.*,
      case
        when coalesce(email, '') = '' then 'Missing email'
        when email !~ '^[^@[:space:]]+@[^@[:space:]]+$' then 'Email does not look right'
        when split_part(email, '@', 2) <> lower(v_domain) then 'Email must end in @' || v_domain
        when coalesce(student_id, '') !~ '^[0-9]{5,9}$' then 'Student ID must be 5 to 9 digits'
        when coalesce(first_name, '') = '' or coalesce(last_name, '') = '' then 'Missing first or last name'
        when coalesce(grade_text, '') !~ '^(9|10|11|12)$' then 'Grade must be 9, 10, 11 or 12'
        when count(*) over (partition by email) > 1 then 'Email appears more than once in the file'
        when count(*) over (partition by student_id) > 1 then 'Student ID appears more than once in the file'
        when exists (select 1 from public.roster o where o.student_id = raw.student_id and o.email <> raw.email)
          then 'Student ID already belongs to another student'
      end as reason
    from raw
  )
  select jsonb_agg(to_jsonb(checked) order by ord) into v_stage from checked;

  with s as (
    select * from jsonb_to_recordset(v_stage) as x(
      ord int, email text, student_id text, first_name text, last_name text,
      preferred_name text, grade_text text, reason text)
    where reason is null
  ), g as (
    select s.*, (r.email is not null) as present,
      array_remove(array[
        case when r.student_id is distinct from s.student_id then 'student_id' end,
        case when r.first_name is distinct from s.first_name then 'first_name' end,
        case when r.last_name is distinct from s.last_name then 'last_name' end,
        case when r.preferred_name is distinct from s.preferred_name then 'preferred_name' end,
        case when r.grade_level is distinct from s.grade_text::smallint then 'grade_level' end,
        case when not r.active then 'active' end
      ], null) as fields
    from s left join public.roster r on r.email = s.email
  )
  select coalesce(jsonb_agg(to_jsonb(g) order by g.email), '[]'::jsonb) into v_work from g;

  select coalesce(jsonb_agg(w.email order by w.email), '[]'::jsonb) into v_new
  from jsonb_to_recordset(v_work) as w(email text, present boolean) where not w.present;
  select coalesce(jsonb_agg(jsonb_build_object('email', w.email, 'fields', w.fields) order by w.email), '[]'::jsonb) into v_changed
  from jsonb_to_recordset(v_work) as w(email text, present boolean, fields jsonb)
  where w.present and jsonb_array_length(w.fields) > 0;
  select count(*)::int into v_unchanged
  from jsonb_to_recordset(v_work) as w(present boolean, fields jsonb)
  where w.present and jsonb_array_length(w.fields) = 0;
  select coalesce(jsonb_agg(r.email order by r.email), '[]'::jsonb) into v_deact
  from public.roster r
  where r.active and r.email not in (select x.email from jsonb_to_recordset(v_stage) as x(email text) where x.email is not null);
  select coalesce(jsonb_agg(jsonb_build_object('row', x.ord, 'reason', x.reason) order by x.ord), '[]'::jsonb) into v_bad
  from jsonb_to_recordset(v_stage) as x(ord int, reason text) where x.reason is not null;

  v_diff := jsonb_build_object('new', v_new, 'changed', v_changed, 'unchanged', v_unchanged,
                               'deactivated', v_deact, 'bad', v_bad);
  v_hash := md5(v_diff::text);
  v_diff := v_diff || jsonb_build_object('hash', v_hash);

  if p_dry_run then
    return v_diff;
  end if;

  if p_diff_hash is distinct from v_hash then
    raise exception 'The roster changed since you previewed it. Preview it again before importing.'
      using errcode = 'GZ007';
  end if;
  if jsonb_array_length(v_bad) > 0 then
    raise exception 'Fix the rows marked in the preview before importing.' using errcode = 'GZ011';
  end if;

  -- Nothing to do: a repeat of an applied import writes no rows at all.
  if jsonb_array_length(v_new) = 0 and jsonb_array_length(v_changed) = 0 and jsonb_array_length(v_deact) = 0 then
    return v_diff;
  end if;

  v_counts := jsonb_build_object('new', jsonb_array_length(v_new), 'changed', jsonb_array_length(v_changed),
    'unchanged', v_unchanged, 'deactivated', jsonb_array_length(v_deact));
  insert into public.roster_imports (actor, file_name, counts)
  values (p_actor, p_file_name, v_counts) returning id into v_batch;

  insert into public.roster (email, student_id, first_name, last_name, preferred_name, grade_level, active, source, import_batch)
  select w.email, w.student_id, w.first_name, w.last_name, w.preferred_name, w.grade_text::smallint, true, 'csv', v_batch
  from jsonb_to_recordset(v_work) as w(email text, student_id text, first_name text, last_name text,
                                        preferred_name text, grade_text text, present boolean, fields jsonb)
  where not w.present or jsonb_array_length(w.fields) > 0
  on conflict (email) do update set
    student_id = excluded.student_id, first_name = excluded.first_name, last_name = excluded.last_name,
    preferred_name = excluded.preferred_name, grade_level = excluded.grade_level,
    active = true, source = 'csv', import_batch = excluded.import_batch, updated_at = now();

  update public.roster set active = false, updated_at = now()
  where email in (select jsonb_array_elements_text(v_deact));

  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'roster.import', 'roster', v_batch::text,
    format('Imported %s: %s new, %s changed, %s unchanged, %s deactivated',
      coalesce(p_file_name, 'roster file'), v_counts ->> 'new', v_counts ->> 'changed',
      v_counts ->> 'unchanged', v_counts ->> 'deactivated'));

  return v_diff || jsonb_build_object('batch', v_batch);
end;
$$;

alter function public.upsert_roster_batch(jsonb, boolean, text, text, text) owner to postgres;
revoke all on function public.upsert_roster_batch(jsonb, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.upsert_roster_batch(jsonb, boolean, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Hygiene: earlier public functions (0001-0028) that break the house rules get
-- their settings and grants fixed. ALTER and REVOKE only, bodies untouched.
-- Extension-owned functions (pgcrypto etc.) are skipped.
--   * search_path missing or containing pg_temp  -> public, pg_catalog
--   * EXECUTE for public/anon/authenticated      -> revoked
--   * non-trigger functions                      -> EXECUTE to service_role
--   * trigger-only functions                     -> no EXECUTE grant at all
-- ---------------------------------------------------------------------------
do $$
declare f record; cfg text;
begin
  for f in
    select p.oid, p.oid::regprocedure as sig, p.prorettype = 'pg_catalog.trigger'::regtype as is_trigger,
           p.prokind, p.proconfig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind in ('f', 'p')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    select c into cfg from unnest(coalesce(f.proconfig, '{}'::text[])) c where c like 'search_path=%' limit 1;
    if cfg is null or cfg like '%pg_temp%' then
      execute format('alter function %s set search_path = public, pg_catalog', f.sig);
    end if;
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if not f.is_trigger then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end
$$;

-- Coordinator-requested hygiene: display_name helper runs as definer; every
-- ordinary public table has RLS on and no public/anon/authenticated privileges
-- (service_role grants unchanged).
alter function public.display_name(text) security definer;

do $$
declare t record;
begin
  for t in select c.oid::regclass as rel from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
      and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
  loop
    execute format('alter table %s enable row level security', t.rel);
    execute format('revoke all on table %s from public, anon, authenticated', t.rel);
  end loop;
end
$$;
