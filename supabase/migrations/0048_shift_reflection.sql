-- One-line reflection after a shift (#208, epic #139).
-- signups.reflection (max 280) and reflected_at, written only by set_signup_reflection:
-- the student's own confirmed-present, unvoided row, until 7 days after the shift ends.
-- A trigger rejects any other writer (staff, RLS self-update), so staff cannot edit it.
-- Errors: GZ022 not attended, GZ023 window closed, GZ024 too long. Idempotent, one transaction.
-- Rollback: drop function set_signup_reflection(uuid, text, text), signups_reflection_guard();
--   drop trigger signups_reflection_guard on signups; alter table signups drop column reflection, reflected_at.
begin;

alter table public.signups add column if not exists reflection text;
alter table public.signups add column if not exists reflected_at timestamptz;
alter table public.signups drop constraint if exists signups_reflection_check;
alter table public.signups add constraint signups_reflection_check
  check (reflection is null or (char_length(reflection) between 1 and 280 and reflection !~ '[[:cntrl:]]')) not valid;

create or replace function public.signups_reflection_guard() returns trigger
language plpgsql set search_path = public, pg_catalog as $$
begin
  if current_setting('gatsby.reflection', true) = 'on' or current_setting('gatsby.purge', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    if new.reflection is not null or new.reflected_at is not null then
      raise exception 'Only the student can write a reflection.' using errcode = 'GZ022';
    end if;
  elsif new.reflection is distinct from old.reflection or new.reflected_at is distinct from old.reflected_at then
    raise exception 'Only the student can write a reflection.' using errcode = 'GZ022';
  end if;
  return new;
end $$;

drop trigger if exists signups_reflection_guard on public.signups;
create trigger signups_reflection_guard before insert or update on public.signups
  for each row execute function public.signups_reflection_guard();

-- Blank clears it. Control characters (newlines included) are stripped, so it is one plain line.
create or replace function public.set_signup_reflection(p_signup_id uuid, p_email text, p_text text)
returns jsonb
language plpgsql security definer set search_path = public, pg_catalog set statement_timeout = '3s' as $$
declare v_sig public.signups%rowtype; v_end timestamptz; v_clean text;
begin
  select * into v_sig from public.signups where id = p_signup_id for update;
  if not found or lower(v_sig.student_email) <> lower(p_email) then
    raise exception 'That signup is gone.' using errcode = 'P0002';
  end if;
  select ends_at into v_end from public.opportunities where id = v_sig.opportunity_id;
  if v_sig.state <> 'active' or v_sig.attended is not true
     or not exists (select 1 from public.hours_entries where signup_id = v_sig.id and voided_at is null) then
    raise exception 'You can only reflect on a shift you attended.' using errcode = 'GZ022';
  end if;
  if now() > v_end + interval '7 days' then
    raise exception 'Reflections close 7 days after the shift.' using errcode = 'GZ023';
  end if;
  v_clean := nullif(btrim(regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]+', ' ', 'g')), '');
  if char_length(v_clean) > 280 then
    raise exception 'Keep it to 280 characters.' using errcode = 'GZ024';
  end if;
  perform set_config('gatsby.reflection', 'on', true);
  update public.signups set reflection = v_clean, reflected_at = case when v_clean is null then null else now() end
   where id = v_sig.id returning * into v_sig;
  return jsonb_build_object('reflection', v_sig.reflection, 'reflected_at', v_sig.reflected_at);
end $$;

revoke all on function public.set_signup_reflection(uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_signup_reflection(uuid, text, text) to service_role;

commit;
