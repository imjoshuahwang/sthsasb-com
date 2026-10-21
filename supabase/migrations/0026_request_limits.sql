-- Hours-request limits (issue #97): hours <= 24, justification <= 1,000
-- chars, at most 5 pending requests per student.
--
-- Idempotent and safe on existing data: the CHECK constraints are added
-- NOT VALID (enforced for new/changed rows, existing rows are not scanned or
-- rejected), and the pending cap is a BEFORE INSERT trigger so it never
-- blocks reverting a resolved request back to pending (migration 0023).

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.hours_requests'::regclass and conname = 'hours_requests_hours_max_check') then
    alter table public.hours_requests
      add constraint hours_requests_hours_max_check check (hours <= 24) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.hours_requests'::regclass and conname = 'hours_requests_justification_len_check') then
    alter table public.hours_requests
      add constraint hours_requests_justification_len_check check (char_length(justification) <= 1000) not valid;
  end if;
end $$;

create or replace function public.enforce_hours_requests_pending_cap()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.status = 'pending' then
    -- Serialize concurrent inserts for the same student.
    perform pg_advisory_xact_lock(hashtext('hours_requests_pending:' || lower(new.student_email)));
    if (select count(*) from public.hours_requests
         where lower(student_email) = lower(new.student_email) and status = 'pending') >= 5 then
      raise exception 'too many pending hours requests (max 5)' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists hours_requests_pending_cap on public.hours_requests;
create trigger hours_requests_pending_cap
  before insert on public.hours_requests
  for each row execute function public.enforce_hours_requests_pending_cap();
