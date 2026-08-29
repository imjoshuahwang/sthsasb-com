-- Credential accounts: email + password for real sign-in. Separate from
-- public.students (the display-name/grade directory) — an account is a login
-- credential, a student row is a ranking-directory entry; registration
-- upserts both (see src/lib/data/supabase.ts createAccount -> touchStudent).

create table if not exists public.accounts (
  email          text primary key check (email = lower(email)),
  name           text not null,
  password_hash  text not null,
  -- Audit only. The live role is re-derived from the email on every request
  -- (src/lib/auth/index.ts deriveRole) so that changing ADMIN_EMAILS takes
  -- effect immediately instead of stranding outstanding session cookies with
  -- a stale role. This column records what the account claimed at signup —
  -- notably, whether it presented the staff invite code.
  role           text not null default 'student'
                 check (role in ('admin', 'staff', 'student')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Re-runnable for a database created before the role column existed.
alter table public.accounts
  add column if not exists role text not null default 'student';
do $$
begin
  alter table public.accounts
    add constraint accounts_role_check check (role in ('admin', 'staff', 'student'));
exception
  when duplicate_object then null;
end $$;

grant all on public.accounts to service_role;

-- Service-role only: the Next.js server always connects with the service
-- role key (src/lib/data/supabase.ts), which carries BYPASSRLS. RLS is
-- enabled with zero policies as a backstop — no anon/authenticated role can
-- read or write password hashes directly.
alter table public.accounts enable row level security;
