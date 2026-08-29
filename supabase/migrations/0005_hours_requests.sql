-- Student-initiated hours requests: "I did N hours of something ASB didn't
-- track directly, here's why, here's an optional voucher note" — sits in the
-- Gatsby triage deck until an admin/staff member approves (grants the hours
-- via the normal adjustHours path) or denies it.
--
-- Approval flow (see src/lib/data/supabase.ts resolveHoursRequest) claims the
-- row with `where status = 'pending'` before granting hours, so a
-- double-resolve (two admins racing the same triage card) can update the row
-- at most once and can never double-grant.

create table if not exists public.hours_requests (
  id              uuid primary key default gen_random_uuid(),
  student_email   text not null,
  student_name    text not null,
  hours           numeric not null check (hours > 0),
  justification   text not null,
  voucher_note    text,
  status          text not null default 'pending'
                  check (status in ('pending', 'approved', 'denied')),
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz,
  resolved_by     text
);

create index if not exists hours_requests_status_idx on public.hours_requests (status);
create index if not exists hours_requests_student_email_idx on public.hours_requests (student_email);

-- Same reasoning as every other table here: the Next.js server connects as
-- service_role, and new tables are not auto-granted.
grant all on public.hours_requests to service_role;

-- Service-role only, same posture as accounts/triage_decisions: no
-- anon/authenticated policy, since every read and write goes through the
-- server's service-role client.
alter table public.hours_requests enable row level security;
