-- 0043: permission-slip gate (#178, epic #139). Idempotent; safe before or after 0030-0042.
-- A student's slip is "on file" iff roster.slip_school_year equals the app_settings school_year,
-- so it expires on its own at rollover with no sweep job. An event with requires_slip refuses
-- active signups (GZ012) from students without one, whatever path the insert takes.
-- Rollback: drop trigger signups_require_permission_slip on public.signups;
--   drop function public.enforce_event_permission_slip();
--   alter table public.opportunity_events drop column requires_slip;
--   alter table public.roster drop column slip_school_year;

begin;

alter table public.roster add column if not exists slip_school_year text;
alter table public.opportunity_events add column if not exists requires_slip boolean not null default false;

create or replace function public.enforce_event_permission_slip()
returns trigger
language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if new.state is distinct from 'active' then return new; end if;
  if not exists (
    select 1 from public.opportunities o
    join public.opportunity_events e on e.id = o.event_id
    where o.id = new.opportunity_id and e.requires_slip
  ) then
    return new;
  end if;
  if exists (
    select 1 from public.roster r
    where r.email = lower(new.student_email)
      and r.slip_school_year is not null
      and r.slip_school_year = (select s.value #>> '{}' from public.app_settings s where s.key = 'school_year')
  ) then
    return new;
  end if;
  raise exception 'This event needs a permission slip on file.' using errcode = 'GZ012';
end;
$$;

alter function public.enforce_event_permission_slip() owner to postgres;
revoke all on function public.enforce_event_permission_slip() from public, anon, authenticated, service_role;

drop trigger if exists signups_require_permission_slip on public.signups;
create trigger signups_require_permission_slip
  before insert on public.signups
  for each row execute function public.enforce_event_permission_slip();

commit;
