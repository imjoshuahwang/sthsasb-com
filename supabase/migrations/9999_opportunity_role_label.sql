-- Optional duty name for a dated shift on the today-at-lunch board.
alter table public.opportunities add column if not exists role_label text;
