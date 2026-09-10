-- Disabled by application configuration until the separately approved rollout gate.
create schema if not exists private;
create table if not exists private.auth_throttle_buckets (
  bucket_kind text not null check (bucket_kind in ('pair', 'source')), key_version smallint not null check (key_version > 0),
  key_digest bytea not null check (octet_length(key_digest) = 32), subject_digest bytea,
  window_started_at timestamptz not null, attempt_count smallint not null check (attempt_count between 0 and 32767),
  last_attempt_at timestamptz not null, expires_at timestamptz not null,
  primary key (bucket_kind, key_version, key_digest),
  check ((bucket_kind = 'pair') = (subject_digest is not null))
);
create index if not exists auth_throttle_buckets_expiry_idx on private.auth_throttle_buckets (expires_at);
create index if not exists auth_throttle_buckets_subject_expiry_idx on private.auth_throttle_buckets (subject_digest, expires_at) where subject_digest is not null;
alter table private.auth_throttle_buckets enable row level security;
revoke all on table private.auth_throttle_buckets from public, anon, authenticated;
grant all on table private.auth_throttle_buckets to service_role;

create or replace function public.begin_login_throttle_attempt(p_scope text, p_pair_digest bytea, p_source_digest bytea, p_subject_digest bytea, p_key_version smallint)
returns table(allowed boolean, retry_after_seconds integer) language plpgsql security definer set search_path = private, pg_catalog as $$
declare v_now timestamptz := now(); v_window timestamptz := date_trunc('minute', now()) - (extract(minute from now())::int % 15) * interval '1 minute'; v_pair int; v_source int;
begin
  if p_scope not in ('signin','register') or p_key_version < 1 or octet_length(p_pair_digest) <> 32 or octet_length(p_source_digest) <> 32 or octet_length(p_subject_digest) <> 32 then raise exception 'invalid throttle arguments'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pair:' || encode(p_pair_digest,'hex'), 0));
  perform pg_advisory_xact_lock(hashtextextended('source:' || encode(p_source_digest,'hex'), 0));
  insert into auth_throttle_buckets(bucket_kind,key_version,key_digest,subject_digest,window_started_at,attempt_count,last_attempt_at,expires_at)
    values ('pair',p_key_version,p_pair_digest,p_subject_digest,v_window,1,v_now,v_now + interval '24 hours')
    on conflict (bucket_kind,key_version,key_digest) do update set attempt_count = case when auth_throttle_buckets.window_started_at = v_window then auth_throttle_buckets.attempt_count + 1 else 1 end, window_started_at = case when auth_throttle_buckets.window_started_at = v_window then auth_throttle_buckets.window_started_at else v_window end, last_attempt_at = v_now, expires_at = v_now + interval '24 hours' returning attempt_count into v_pair;
  insert into auth_throttle_buckets(bucket_kind,key_version,key_digest,subject_digest,window_started_at,attempt_count,last_attempt_at,expires_at)
    values ('source',p_key_version,p_source_digest,null,v_window,1,v_now,v_now + interval '24 hours')
    on conflict (bucket_kind,key_version,key_digest) do update set attempt_count = case when auth_throttle_buckets.window_started_at = v_window then auth_throttle_buckets.attempt_count + 1 else 1 end, window_started_at = case when auth_throttle_buckets.window_started_at = v_window then auth_throttle_buckets.window_started_at else v_window end, last_attempt_at = v_now, expires_at = v_now + interval '24 hours' returning attempt_count into v_source;
  allowed := v_pair <= 10 and v_source <= 30; retry_after_seconds := greatest(0, ceil(extract(epoch from (v_window + interval '15 minutes' - v_now)))::int); return next;
end $$;
create or replace function public.cleanup_login_throttle_buckets(p_limit integer default 100) returns integer language plpgsql security definer set search_path = private, pg_catalog as $$ declare n integer; begin if p_limit < 1 or p_limit > 1000 then raise exception 'invalid cleanup limit'; end if; with expired as (select ctid from auth_throttle_buckets where expires_at < now() order by expires_at limit p_limit) delete from auth_throttle_buckets where ctid in (select ctid from expired); get diagnostics n = row_count; return n; end $$;
create or replace function public.reset_login_throttle_pair(p_scope text, p_pair_digest bytea, p_key_version smallint) returns void language plpgsql security definer set search_path = private, pg_catalog as $$ begin if p_scope not in ('signin','register') or p_key_version < 1 or octet_length(p_pair_digest) <> 32 then raise exception 'invalid throttle arguments'; end if; delete from auth_throttle_buckets where bucket_kind='pair' and key_version=p_key_version and key_digest=p_pair_digest; end $$;
create or replace function public.clear_login_throttle_subject(p_scope text, p_subject_digest bytea, p_key_version smallint) returns integer language plpgsql security definer set search_path = private, pg_catalog as $$ declare n integer; begin if p_scope not in ('signin','register') or p_key_version < 1 or octet_length(p_subject_digest) <> 32 then raise exception 'invalid throttle arguments'; end if; delete from auth_throttle_buckets where bucket_kind='pair' and key_version=p_key_version and subject_digest=p_subject_digest; get diagnostics n = row_count; return n; end $$;
revoke all on function public.begin_login_throttle_attempt(text,bytea,bytea,bytea,smallint), public.reset_login_throttle_pair(text,bytea,smallint), public.clear_login_throttle_subject(text,bytea,smallint), public.cleanup_login_throttle_buckets(integer) from public, anon, authenticated;
grant execute on function public.begin_login_throttle_attempt(text,bytea,bytea,bytea,smallint), public.reset_login_throttle_pair(text,bytea,smallint), public.clear_login_throttle_subject(text,bytea,smallint), public.cleanup_login_throttle_buckets(integer) to service_role;
