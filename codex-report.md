# Wave 3B report — public board and leaderboard cache

## Outcome

Completed Wave 3B from `HANDOFF.md`.

The public opportunities page and public leaderboard now use short-lived
Next.js `unstable_cache` wrappers:

- `/` reads opportunities through `getCachedPublicOpportunities()`
- `/leaderboard` reads rankings through `getCachedPublicLeaderboard()`
- both caches revalidate every 10 seconds
- mutation paths now invalidate the matching cache tags with
  `revalidateTag(tag, { expire: 0 })`

Admin reads that need hidden/draft data still call the live data layer directly.

## Files changed

- `src/lib/data/public-cache.ts` — cache wrappers, tags, and invalidation helpers
- `src/app/(site)/page.tsx` — uses cached public opportunities
- `src/app/(site)/leaderboard/page.tsx` — uses cached public leaderboard
- `src/app/admin/actions.ts` — invalidates public opportunity/leaderboard tags after relevant staff mutations
- `src/app/admin/hours/actions.ts` — invalidates leaderboard after manual hour adjustments
- `src/app/admin/import/actions.ts` — invalidates both public caches after roster import
- `src/app/admin/signups/actions.ts` — invalidates board/leaderboard after attendance or signup removal
- `src/components/student/actions.ts` — invalidates public opportunity board after student signup/cancel
- `src/app/api/gatsby/signup/route.ts` and `src/app/api/gatsby/cancel/route.ts` — invalidates board after Gatsby student signup/cancel
- `src/app/api/gatsby/manage/_lib/actions.ts` — invalidates public tags after Gatsby opportunity, hours, attendance, profile, and triage writes

## Verification receipts

```text
$ npx tsc --noEmit
# exit 0
```

```text
$ npx eslint src/
# exit 0
```

```text
$ npm run dev -- --webpack
> asb-signup@0.1.0 dev
> next dev --webpack

▲ Next.js 16.3.2 (webpack)
- Local:         http://localhost:3000
- Network:       http://192.168.4.33:3000
- Environments: .env.local
✓ Ready in 305ms
✓ Running next.config.ts took 15ms
```

Browser timing/network receipts after the routes compiled:

```text
$ browse reload / on localhost:3000
Reloaded http://localhost:3000/
Network idle
ttfb         65ms
load         677ms
total        677ms
GET http://localhost:3000/ → 200 (65ms, 11030B)
GET http://localhost:3000/?_rsc=6vtVf9jdg7RPZ7S_ → 200 (12ms, 4635B)
```

```text
$ browse reload /leaderboard on localhost:3000
Reloaded http://localhost:3000/leaderboard
Network idle
ttfb         100ms
load         701ms
total        701ms
GET http://localhost:3000/leaderboard → 200 (100ms, 12863B)
```

Clean HTTP repeat-load timings:

```text
$ for path in / / /leaderboard /leaderboard; do /usr/bin/curl -sS -o /dev/null -w "$path status=%{http_code} ttfb=%{time_starttransfer}s total=%{time_total}s\n" "http://localhost:3000$path"; done
/ status=200 ttfb=0.047456s total=0.047560s
/ status=200 ttfb=0.023111s total=0.023201s
/leaderboard status=200 ttfb=0.037864s total=0.037978s
/leaderboard status=200 ttfb=0.034448s total=0.034637s
```

Next wrote the expected tagged cache entries:

```text
$ node -e '...inspect .next/dev/cache/fetch-cache/*...'
.next/dev/cache/fetch-cache/1a10ad249380a505f27f67a175168970c637c9e636ffa84e5c0f3e25b061a260
{
  "kind": "FETCH",
  "tags": [
    "public-leaderboard"
  ],
  "revalidate": 10,
  "bodyLen": 854
}
.next/dev/cache/fetch-cache/c4601ccd7748eaab20b8966753e309f88d191a977881d6989c1867e796e9914a
{
  "kind": "FETCH",
  "tags": [
    "public-opportunities"
  ],
  "revalidate": 10,
  "bodyLen": 3087
}
```

## Notes / boundaries

- I used `unstable_cache`, not `"use cache"`, matching the handoff decision.
- I used `revalidateTag(tag, { expire: 0 })` because this Next 16 install
  requires the second argument and documents `{ expire: 0 }` for immediate
  expiration.
- Dev-browser console has HMR WebSocket errors from the local webpack dev
  server/browser daemon path. The app still rendered and returned 200s; I did
  not treat those dev-HMR errors as a product regression.
- I did not run Wave 4A/4B.
