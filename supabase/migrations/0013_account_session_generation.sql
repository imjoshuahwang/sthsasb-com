-- P0-4 fix: password reset must invalidate outstanding session cookies.
-- Without a per-account counter, a stolen 30-day session cookie survives a
-- password reset for the rest of its life — verification only checks the
-- HMAC signature and expiry, neither of which changes when a password does.
--
-- `session_generation` is signed into the session cookie at login time
-- (src/app/login/actions.ts) and compared against this column on every
-- request (src/lib/auth/index.ts getSession()). Bumping this column makes
-- every outstanding cookie for the account stale immediately, forcing a
-- fresh sign-in.
--
alter table public.accounts
  add column if not exists session_generation integer not null default 1;
