do $$
declare p bytea := decode(repeat('71',32),'hex'); s bytea := decode(repeat('72',32),'hex'); u bytea := decode(repeat('73',32),'hex'); n integer; denied boolean := false;
begin
  delete from private.auth_throttle_buckets where key_version in (97,96);
  insert into private.auth_throttle_buckets(bucket_kind,key_version,key_digest,subject_digest,window_started_at,attempt_count,last_attempt_at,expires_at)
  select 'source',97,decode(lpad(to_hex(i),64,'0'),'hex'),null,now(),1,now(),now()-interval '1 second' from generate_series(1,105) i;
  n := public.cleanup_login_throttle_buckets(100); if n <> 100 then raise exception 'cleanup cap failed: %', n; end if;
  n := public.cleanup_login_throttle_buckets(100); if n <> 5 then raise exception 'cleanup remainder failed: %', n; end if;
  perform public.begin_login_throttle_attempt('signin',p,s,u,96::smallint);
  perform public.clear_login_throttle_subject('signin',u,96::smallint);
  if exists (select 1 from private.auth_throttle_buckets where key_version=96 and bucket_kind='pair') then raise exception 'support clear retained pair'; end if;
  if not exists (select 1 from private.auth_throttle_buckets where key_version=96 and bucket_kind='source') then raise exception 'support clear removed source'; end if;
  begin set local role anon; perform public.cleanup_login_throttle_buckets(1); exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'anon cleanup rpc granted'; end if;
  delete from private.auth_throttle_buckets where key_version in (97,96);
end $$;
