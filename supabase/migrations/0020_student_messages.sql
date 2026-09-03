-- Private staff-to-student notes. These are used for signup removals and
-- corrections, and are deliberately separate from public announcements.

create table if not exists public.student_messages (
  id            uuid primary key default gen_random_uuid(),
  student_email text not null,
  body          text not null check (char_length(trim(body)) > 0),
  author        text not null,
  signup_id     uuid references public.signups(id) on delete set null,
  created_at    timestamptz not null default now()
);

create index if not exists student_messages_recipient_idx
  on public.student_messages (student_email, created_at desc);

grant all on public.student_messages to service_role;
alter table public.student_messages enable row level security;
-- This is served only through server actions and the service role. No client
-- policy is granted, so a student cannot enumerate another student's notes.
