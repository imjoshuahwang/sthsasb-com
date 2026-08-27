-- Gatsby manager: status-only coordination records. Do not store student
-- phone numbers, signatures, or uploaded paperwork here; the source files
-- remain in the district-controlled Google Drive.

create table if not exists public.asb_tasks (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  stage       text not null default 'backlog'
               check (stage in ('backlog','in_progress','review','completed')),
  event       text,
  assignee    text,
  created_by  text not null,
  created_at  timestamptz not null default now()
);

create index if not exists asb_tasks_stage_idx on public.asb_tasks (stage, created_at desc);

create table if not exists public.asb_messages (
  id          uuid primary key default gen_random_uuid(),
  channel     text not null check (channel in ('mr-pham','homecoming','rallies','fundraisers')),
  body        text not null check (char_length(body) between 1 and 4000),
  author      text not null,
  created_at  timestamptz not null default now()
);

create index if not exists asb_messages_channel_idx on public.asb_messages (channel, created_at);

create table if not exists public.paperwork_items (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  type        text not null,
  state       text not null default 'draft'
               check (state in ('draft','submitted','under_review','approved','tabled','rejected','completed')),
  drive_url   text,
  created_by  text not null,
  created_at  timestamptz not null default now()
);

create index if not exists paperwork_items_state_idx on public.paperwork_items (state, created_at desc);

grant all on public.asb_tasks, public.asb_messages, public.paperwork_items to service_role;

alter table public.asb_tasks enable row level security;
alter table public.asb_messages enable row level security;
alter table public.paperwork_items enable row level security;
