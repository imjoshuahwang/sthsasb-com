-- #195: one private seen cursor per staff email; no feed or notification table.
-- Rollback: delete keys with prefix cancel_seen:, then restore the 0049 checks.
alter table public.app_settings drop constraint if exists app_settings_key_check;
alter table public.app_settings add constraint app_settings_key_check
  check (key in ('hours_goal', 'school_year', 'advisor_label', 'bell_times', 'student_email_domain', 'grade_bands', 'grading_periods', 'at_risk_lead_days')
    or key ~ '^cancel_seen:[a-z0-9._%+\-]+@[a-z0-9.\-]+$');

alter table public.app_settings drop constraint if exists app_settings_value_check;
alter table public.app_settings add constraint app_settings_value_check
  check (
    case
      when key like 'cancel_seen:%' then
        jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^\d{4}-\d{2}-\d{2}T'
      when key = 'hours_goal' then
        case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric between 1 and 500 else false end
      when key = 'school_year' then
        case when jsonb_typeof(value) = 'string' then (value #>> '{}') ~ '^\d{4}-\d{2}$' else false end
      when key = 'bell_times' then jsonb_typeof(value) = 'object'
      when key = 'grade_bands' then public.valid_grade_bands(value)
      when key = 'grading_periods' then public.valid_grading_periods(value)
      when key = 'at_risk_lead_days' then
        case when jsonb_typeof(value) = 'number' then (value #>> '{}') ~ '^\d+$' and (value #>> '{}')::numeric between 1 and 60 else false end
      else jsonb_typeof(value) = 'string'
    end
  );

-- Reading the advisor home records a seen cursor. Keep those receipts out of
-- Recent changes; the actual cancellation remains in audit_log.
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) - array['password_hash','code_hash'] end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) - array['password_hash','code_hash'] end;
  v_row jsonb := coalesce(v_new, v_old);
begin
  if tg_table_name = 'app_settings' and v_row ->> 'key' like 'cancel_seen:%' then return null; end if;
  insert into public.audit_log (actor, action, entity, entity_id, detail, before, after, source)
  values (
    coalesce(nullif(current_setting('gatsby.actor', true), ''), 'system'),
    tg_table_name || '.' || lower(tg_op), tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'email', v_row ->> 'key', v_row ->> 'day', v_row ->> 'student_email', 'unknown'),
    'Row ' || lower(tg_op) || ' on ' || tg_table_name,
    v_old, v_new, 'trigger'
  );
  return null;
end;
$$;
