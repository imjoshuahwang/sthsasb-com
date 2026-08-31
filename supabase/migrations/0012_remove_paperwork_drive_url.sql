-- Paperwork tracking is status-only. Remove the legacy external-file link so
-- no account can attach or retrieve a Drive URL through the app.
alter table public.paperwork_items drop column if exists drive_url;
