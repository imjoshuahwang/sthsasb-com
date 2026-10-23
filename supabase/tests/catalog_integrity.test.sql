-- Catalog-driven integrity guards (#171, ADR 0002). Run by `supabase test db`.
-- Each check lists violators so a failure names the offending object, and it
-- covers functions and tables that later migrations add, with no hardcoded lists.
begin;
select plan(5);

create temp view fn as
select p.oid, p.proname::text as name, pg_get_function_identity_arguments(p.oid) as args, p, p.prorettype = 'pg_catalog.trigger'::regtype as is_trigger
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');

create temp view tbl as
select c.oid, c.relname::text as name, c.relrowsecurity
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e');

select is_empty(
  $$ select name || '(' || args || ')' from fn where not is_trigger and not (p).prosecdef order by 1 $$,
  'every non-trigger public function is SECURITY DEFINER');

select is_empty(
  $$ select name || '(' || args || ')' from fn
     where not exists (select 1 from unnest(coalesce((p).proconfig, '{}')) c where c like 'search_path=%')
     order by 1 $$,
  'every public function pins search_path');

-- Trigger functions are excluded: Postgres refuses to call them directly, so EXECUTE on them grants nothing.
select is_empty(
  $$ select name || '(' || args || ')' from fn
     where not is_trigger and (has_function_privilege('anon', oid, 'execute')
        or has_function_privilege('authenticated', oid, 'execute')
        or exists (select 1 from aclexplode(coalesce((p).proacl, acldefault('f', (p).proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'))
     order by 1 $$,
  'no public non-trigger function is executable by PUBLIC, anon or authenticated');

select is_empty(
  $$ select name from tbl
     where not relrowsecurity
        or has_table_privilege('anon', oid, 'select,insert,update,delete,truncate,references,trigger')
        or has_table_privilege('authenticated', oid, 'select,insert,update,delete,truncate,references,trigger')
     order by 1 $$,
  'every public table has RLS on and no anon/authenticated privileges');

-- Student-email columns must FK public.roster(email). Excluded: roster (the
-- target itself) and accounts (the sign-in identity row, which keys the roster
-- rather than referencing it). Add an exclusion here only with a reason.
select is_empty(
  $$ select t.name || '.' || a.attname
     from tbl t
     join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
     where (a.attname in ('email', 'student_email') or a.attname like '%\_student\_email')
       and t.name not in ('roster', 'accounts')
       and not exists (
         select 1 from pg_constraint k
         where k.conrelid = t.oid and k.contype = 'f'
           and k.confrelid = 'public.roster'::regclass
           and k.conkey = array[a.attnum]
       )
     order by 1 $$,
  'every student-email column has a foreign key to public.roster(email)');

select * from finish();
rollback;
