-- #160 Advisor-issued one-time reset codes. Any approved staff issues a 6-digit
-- code for a student; the student redeems it with a new password. Only an
-- HMAC-SHA256 of the code (server pepper, computed in src/lib/auth) is stored.
-- Self-contained and idempotent: safe to re-run, safe before/after 0029-0039.

create table if not exists public.reset_codes (
  id          uuid primary key default gen_random_uuid(),
  email       text not null references public.accounts (email) on update cascade on delete cascade,
  code_hash   bytea not null check (octet_length(code_hash) = 32),
  issued_by   text not null,
  issued_at   timestamptz not null default now(),
  expires_at  timestamptz not null,
  attempts    smallint not null default 0 check (attempts between 0 and 5),
  used_at     timestamptz,
  revoked_at  timestamptz,
  constraint reset_codes_expiry_check check (expires_at <= issued_at + interval '15 minutes')
);

-- One live code per account; two parallel issues cannot both win.
create unique index if not exists reset_codes_one_live_idx
  on public.reset_codes (email) where used_at is null and revoked_at is null;

alter table public.reset_codes enable row level security;
revoke all on table public.reset_codes from public, anon, authenticated;
grant all on table public.reset_codes to service_role;

create or replace function public.issue_reset_code(p_email text, p_code_hash bytea, p_actor text)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_email text := lower(trim(p_email));
  v_role text;
  v_expires timestamptz := now() + interval '15 minutes';
begin
  perform set_config('gatsby.actor', p_actor, true);
  -- The account row lock serializes parallel issues for one student, so the
  -- revoke-then-insert below never races (the unique index is the backstop).
  select role into v_role from public.accounts where email = v_email for update;
  if not found or v_role <> 'student' then
    raise exception 'No student account for that email.' using errcode = 'GZ009';
  end if;
  update public.reset_codes set revoked_at = now()
    where email = v_email and used_at is null and revoked_at is null;
  insert into public.reset_codes (email, code_hash, issued_by, issued_at, expires_at)
    values (v_email, p_code_hash, lower(trim(p_actor)), now(), v_expires);
  insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (lower(trim(p_actor)), 'account.reset_code_issued', 'account', v_email, 'Reset code issued');
  return v_expires;
end;
$$;

-- Returns true when the code was right and the password was changed. Every
-- failure (no live code, expired, used, locked out, wrong code) returns false:
-- one outcome, no oracle. It returns instead of raising because a raise would
-- roll back the wrong-attempt increment; the data layer turns false into GZ008.
create or replace function public.redeem_reset_code(p_email text, p_code_hash bytea, p_new_password_hash text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_email text := lower(trim(p_email));
  v_status text;
  v_role text;
  v_row public.reset_codes%rowtype;
begin
  perform set_config('gatsby.actor', v_email, true);
  -- Same lock order as issue_reset_code: account, then code row.
  select status, role into v_status, v_role from public.accounts where email = v_email for update;
  if not found or v_status <> 'active' or v_role <> 'student' then return false; end if;
  select * into v_row from public.reset_codes
    where email = v_email and used_at is null and revoked_at is null for update;
  if not found or v_row.expires_at <= now() or v_row.attempts >= 5 then return false; end if;
  if v_row.code_hash <> p_code_hash then
    update public.reset_codes set attempts = attempts + 1 where id = v_row.id;
    return false;
  end if;
  update public.reset_codes set used_at = now() where id = v_row.id;
  update public.accounts
    set password_hash = p_new_password_hash,
        session_generation = session_generation + 1,
        updated_at = now()
    where email = v_email;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (v_email, 'account.reset_code_used', 'account', v_email, 'Password reset with a one-time code');
  return true;
end;
$$;

alter function public.issue_reset_code(text, bytea, text) owner to postgres;
alter function public.redeem_reset_code(text, bytea, text) owner to postgres;
revoke all on function public.issue_reset_code(text, bytea, text) from public, anon, authenticated;
revoke all on function public.redeem_reset_code(text, bytea, text) from public, anon, authenticated;
grant execute on function public.issue_reset_code(text, bytea, text) to service_role;
grant execute on function public.redeem_reset_code(text, bytea, text) to service_role;
