-- Two additive features, one migration: an account lifecycle status
-- (deactivate/delete a student, both reversible) and a triage decision log
-- (undo one card, undo a whole deck session, or roll today back to any
-- point). Neither touches an existing column's meaning — both are pure
-- additions and safe to run at any time relative to a deploy.

-- 1. Account status ----------------------------------------------------------
--
-- "deactivated" and "deleted" both block sign-in and drop the account off
-- active rosters; neither deletes a row anywhere, which is what makes both
-- reversible by setting status back to 'active'. See src/lib/types.ts
-- AccountStatus and src/app/admin/students/actions.ts for the app-side gate
-- (password-confirmed for delete and for restoring either state).

alter table public.accounts
  add column if not exists status text not null default 'active';

do $$
begin
  alter table public.accounts
    add constraint accounts_status_check check (status in ('active', 'deactivated', 'deleted'));
exception
  when duplicate_object then null;
end $$;

-- 2. Triage decision history --------------------------------------------------
--
-- One row per resolved triage card (not per snooze/skip — "remind_later" is
-- the only non-terminal outcome logged here, and the deck's "skip" gesture
-- never reaches the server at all). `revert_data` is a small tagged-union
-- payload (see TriageRevertData in src/lib/data/mock.ts and supabase.ts) —
-- exactly what to touch to undo THIS row, never derived by guessing at "the
-- opposite" of the decision, since an attendance card's pre-decision state
-- is null, not false.

create table if not exists public.triage_history (
  id            uuid primary key default gen_random_uuid(),
  session_id    text not null,
  card_id       text not null,
  kind          text not null check (kind in ('attendance', 'staffing', 'club_review', 'hours_request')),
  decision      text not null check (decision in ('yes', 'no', 'remind_later')),
  summary       text not null,
  actor         text not null,
  at            timestamptz not null default now(),
  reverted_at   timestamptz,
  reverted_by   text,
  revert_data   jsonb not null
);

create index if not exists triage_history_session_idx on public.triage_history (session_id);
create index if not exists triage_history_at_idx on public.triage_history (at desc);

grant all on public.triage_history to service_role;

alter table public.triage_history enable row level security;
-- Same reasoning as triage_decisions in 0003: admin-only surface, service
-- role bypasses RLS, no anon/authenticated policy needed.
