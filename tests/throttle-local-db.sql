-- Disposable local-Supabase proof. Synthetic opaque bytea values only; cleanup runs on success.
do $$
declare p bytea := decode(repeat('41',32),'hex'); s bytea := decode(repeat('42',32),'hex'); s2 bytea := decode(repeat('44',32),'hex'); u bytea := decode(repeat('43',32),'hex'); q bytea; r record; i int; denied boolean := false;
begin
  delete from private.auth_throttle_buckets where key_version = 99;
  -- Pair: ten reservations pass; the eleventh is denied; pair reset preserves source.
  for i in 1..10 loop select * into r from public.begin_login_throttle_attempt('signin',p,s,u,99::smallint); if not r.allowed then raise exception 'pair allowed attempt % denied', i; end if; end loop;
  select * into r from public.begin_login_throttle_attempt('signin',p,s,u,99::smallint); if r.allowed then raise exception 'pair threshold missing'; end if;
  perform public.reset_login_throttle_pair('signin',p,99::smallint);
  select * into r from public.begin_login_throttle_attempt('signin',p,s,u,99::smallint); if not r.allowed then raise exception 'pair reset failed'; end if;
  if not exists (select 1 from private.auth_throttle_buckets where bucket_kind='source' and key_version=99 and key_digest=s) then raise exception 'source reset unexpectedly'; end if;
  -- A source bucket is shared only by matching scope/source and limits at two hundred.
  delete from private.auth_throttle_buckets where key_version = 99;
  for i in 1..200 loop q := decode(lpad(to_hex(i),64,'0'),'hex'); select * into r from public.begin_login_throttle_attempt('signin',q,s,decode(lpad(to_hex(i + 100),64,'0'),'hex'),99::smallint); if not r.allowed then raise exception 'source allowed attempt % denied', i; end if; end loop;
  q := decode(repeat('55',32),'hex'); select * into r from public.begin_login_throttle_attempt('signin',q,s,decode(repeat('56',32),'hex'),99::smallint); if r.allowed then raise exception 'source threshold missing'; end if;
  select * into r from public.begin_login_throttle_attempt('register',q,s2,decode(repeat('57',32),'hex'),99::smallint); if not r.allowed then raise exception 'scopes collided'; end if;
  -- Fixed-window replacement and 24-hour expiry cleanup are bounded aggregate behavior.
  update private.auth_throttle_buckets set window_started_at = now() - interval '15 minutes', expires_at = now() - interval '1 second' where key_version=99;
  select * into r from public.begin_login_throttle_attempt('signin',p,s,u,99::smallint); if not r.allowed then raise exception 'expiry/window replacement failed'; end if;
  -- Auth reservation intentionally performs no global cleanup.
  if exists (select 1 from information_schema.columns where table_schema='private' and table_name='auth_throttle_buckets' and column_name in ('email','ip_address','password','headers')) then raise exception 'raw PII column'; end if;
  begin set local role anon; perform 1 from private.auth_throttle_buckets; exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'anon table access granted'; end if;
  delete from private.auth_throttle_buckets where key_version = 99;
end $$;
