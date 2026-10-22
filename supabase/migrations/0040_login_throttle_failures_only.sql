-- Source bucket nets out successes (begin counts, success un-counts), so it effectively counts failures; cap 200 per 15 min for a shared school NAT. Pair limit stays 10.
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
  allowed := v_pair <= 10 and v_source <= 200; retry_after_seconds := greatest(0, ceil(extract(epoch from (v_window + interval '15 minutes' - v_now)))::int); return next;
end $$;
create or replace function public.record_login_throttle_success(p_scope text, p_pair_digest bytea, p_source_digest bytea, p_key_version smallint) returns void language plpgsql security definer set search_path = private, pg_catalog as $$
declare v_window timestamptz := date_trunc('minute', now()) - (extract(minute from now())::int % 15) * interval '1 minute';
begin
  if p_scope not in ('signin','register') or p_key_version < 1 or octet_length(p_pair_digest) <> 32 or octet_length(p_source_digest) <> 32 then raise exception 'invalid throttle arguments'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pair:' || encode(p_pair_digest,'hex'), 0));
  perform pg_advisory_xact_lock(hashtextextended('source:' || encode(p_source_digest,'hex'), 0));
  delete from auth_throttle_buckets where bucket_kind='pair' and key_version=p_key_version and key_digest=p_pair_digest;
  update auth_throttle_buckets set attempt_count = greatest(attempt_count - 1, 0) where bucket_kind='source' and key_version=p_key_version and key_digest=p_source_digest and window_started_at = v_window;
end $$;
revoke all on function public.record_login_throttle_success(text,bytea,bytea,smallint) from public, anon, authenticated;
grant execute on function public.record_login_throttle_success(text,bytea,bytea,smallint) to service_role;
