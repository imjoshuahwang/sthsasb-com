#!/bin/sh
set -eu
q="select allowed from public.begin_login_throttle_attempt('signin', decode(repeat('61',32),'hex'), decode(repeat('62',32),'hex'), decode(repeat('63',32),'hex'), 98::smallint);"
supabase db query --local "delete from private.auth_throttle_buckets where key_version=98;" >/dev/null
mkdir -p /tmp/sthsasb-throttle-concurrency
trap 'rm -rf /tmp/sthsasb-throttle-concurrency; supabase db query --local "delete from private.auth_throttle_buckets where key_version=98;" >/dev/null 2>&1 || true' EXIT
for i in $(seq 1 20); do supabase db query --local --output-format json "$q" > "/tmp/sthsasb-throttle-concurrency/$i" 2>&1 & done
wait
allowed=$(grep -h '"allowed": true' /tmp/sthsasb-throttle-concurrency/* | wc -l | tr -d ' ')
[ "$allowed" = 10 ] || { echo "expected 10 pair allows, got $allowed" >&2; exit 1; }
