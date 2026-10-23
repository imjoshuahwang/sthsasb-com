-- #205 Private calendar feed. A student gets one secret URL; only the
-- SHA-256 of its token is stored (the token is shown once, never recoverable).
-- Self-contained and idempotent: safe to re-run, safe before/after 0029-0041.

create table if not exists public.calendar_tokens (
  id          uuid primary key default gen_random_uuid(),
  email       text not null references public.accounts (email) on update cascade on delete cascade,
  token_hash  bytea not null unique check (octet_length(token_hash) = 32),
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);

-- One active token per student; two parallel regenerations cannot both win.
create unique index if not exists calendar_tokens_one_active_idx
  on public.calendar_tokens (email) where revoked_at is null;

alter table public.calendar_tokens enable row level security;
revoke all on table public.calendar_tokens from public, anon, authenticated;
grant all on table public.calendar_tokens to service_role;

create or replace function public.issue_calendar_token(p_email text, p_token_hash bytea, p_actor text)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_catalog
set statement_timeout = '3s'
as $$
declare
  v_email text := lower(trim(p_email));
  v_role text;
  v_now timestamptz := now();
begin
  perform set_config('gatsby.actor', p_actor, true);
  -- The account row lock serializes parallel regenerations for one student.
  select role into v_role from public.accounts where email = v_email for update;
  if not found or v_role <> 'student' then
    raise exception 'No student account for that email.' using errcode = 'GZ009';
  end if;
  update public.calendar_tokens set revoked_at = v_now where email = v_email and revoked_at is null;
  insert into public.calendar_tokens (email, token_hash, created_at) values (v_email, p_token_hash, v_now);
  insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (lower(trim(p_actor)), 'account.calendar_token_issued', 'account', v_email, 'Calendar feed link issued');
  return v_now;
end;
$$;

revoke all on function public.issue_calendar_token(text, bytea, text) from public, anon, authenticated;
grant execute on function public.issue_calendar_token(text, bytea, text) to service_role;
