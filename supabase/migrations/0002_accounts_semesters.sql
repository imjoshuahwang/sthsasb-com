-- Accounts, password resets, and the semester-aware hours model.
-- Supersedes the parked clubs/paperwork tables (never deployed).
--
-- Hours DO NOT carry over between semesters. We do NOT store a semester column:
-- the bucket is derived from the entry date at read time (Jul-Dec = Fall,
-- Jan-Jun = Spring), so a mis-dated row is fixed by fixing its date, and the
-- boundary rule lives in exactly one place (src/lib/semester.ts).

create table if not exists accounts (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique,
  name          text not null,
  role          text not null check (role in ('student','staff')),
  password_hash text not null,
  must_change_password boolean not null default false,
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);
create index if not exists accounts_role_idx on accounts (role);

create table if not exists password_reset_requests (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  name          text not null,
  status        text not null default 'pending' check (status in ('pending','approved','denied')),
  requested_at  timestamptz not null default now(),
  decided_at    timestamptz,
  decided_by    text,
  temp_password text
);
-- At most one open request per person.
create unique index if not exists password_resets_one_open
  on password_reset_requests (email) where status = 'pending';
create index if not exists password_resets_status_idx on password_reset_requests (status, requested_at desc);

-- hours_entries.created_at is the date the hours were EARNED (imports backdate
-- it), which is what the semester window filters on.
create index if not exists hours_entries_created_at_idx on hours_entries (created_at);
create index if not exists hours_entries_email_created_idx on hours_entries (student_email, created_at);

alter table accounts enable row level security;
alter table password_reset_requests enable row level security;

-- Service-role only, same posture as audit_log in 0001: the Next.js server is
-- the sole client and it holds the service key. Policies are defense in depth.
grant all on accounts to service_role;
grant all on password_reset_requests to service_role;
