# Data backend: mock vs Supabase

The site runs on one of two interchangeable backends, chosen by a single
environment variable. Nothing in `src/app/**` or `src/components/**` knows
or cares which one is active — they only ever call `db` from
`src/lib/data/index.ts`.

| `DATA_BACKEND` | What it uses | When |
|---|---|---|
| unset, or `mock` | In-memory store, seeded with demo data (`src/lib/data/mock.ts`) | Default. What the app runs on today. |
| `supabase` | A real Postgres database via Supabase (`src/lib/data/supabase.ts`) | Once you've created a Supabase project and filled in the keys below. |

## Files that make this work

- `supabase/migrations/0001_init.sql` — the baseline schema: `students`,
  `opportunities`, `signups`, `hours_entries`, `audit_log`, `club_submissions`,
  plus indexes and row-level security policies. Later numbered files in the
  same directory extend that baseline and must also be applied in order.
- `supabase/seed.sql` — the same demo data that's baked into the mock
  backend (fake student names on purpose — never real students), so a fresh
  Supabase project looks identical to what you see today.
- `src/lib/data/supabase.ts` — the real implementation. It talks to Postgres
  using the **service role key**, which bypasses row-level security, because
  every request already goes through the Next.js server first.
- `supabase/migrations/0004_accounts.sql` — the `accounts` table (email +
  password hash) that backs sign-in. Sign-in is email + password, not
  Google OAuth — see `src/app/login/actions.ts` and `src/lib/auth/session.ts`.

## Design rule carried over from the mock backend

Whether a signup is "confirmed" or "waitlisted" is **never stored** — it's
recalculated every time from the list of active signups for that
opportunity, ordered by when they signed up, capped at the opportunity's
capacity. The Supabase version computes this the exact same way in code
(not in SQL), so the two backends can never quietly drift apart.

---

## Steps you (the human) need to do to go live

You'll need a free Supabase account and about 10 minutes. Nothing here
requires touching code.

### 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com), sign in, and click **New
   project**.
2. Pick any name (e.g. "sthsasb") and a database password — save that
   password somewhere, you won't need it day-to-day but it's good to have.
3. Wait for the project to finish provisioning (a couple minutes).

### 2. Run the schema

1. In the Supabase dashboard, open **SQL Editor**.
2. For a new project, run `supabase/migrations/0001_init.sql`, then every later
   migration file in filename order. For an existing deployment, run only the
   files that have not already been applied. Do not assume a Vercel code deploy
   also updates Supabase; they are separate release steps.
3. For the current Admin opportunities and triage pages, confirm both
   `supabase/migrations/0013_opportunity_events_and_series.sql` and
   `supabase/migrations/0016_account_status_and_triage_history.sql` have run.
   Those pages cannot load if their tables are missing. Compare the production
   migration ledger with the repository before applying files because some
   local migration numbers are repeated.
4. If you want the demo data (recommended for testing before real students
   use it): paste the contents of `supabase/seed.sql` and run it too. Skip
   this step for the real production launch — you don't want fake students
   showing up in the real leaderboard.

### 3. Collect your keys

In the Supabase dashboard: **Project Settings → API**.

- **Project URL** → goes in `NEXT_PUBLIC_SUPABASE_URL`
- **anon / public key** → goes in `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- **service_role key** (click "Reveal") → goes in `SUPABASE_SERVICE_ROLE_KEY`

Put these into your deployment's environment variables (Vercel, or
wherever this is hosted), and also set:

```
DATA_BACKEND=supabase
```

The service role key is powerful — it bypasses all the database's access
rules. Never put it in anything that ships to a browser (it already isn't;
only `src/lib/data/supabase.ts`, a server-only file, reads it).

### 4. Set the auth environment variables

There is no OAuth provider to configure — sign-in is email + password,
handled entirely by `src/app/login/actions.ts` against the `accounts` table.

```
AUTH_SECRET=...            # openssl rand -base64 32 — signs the session cookie
ADMIN_SETUP_CODE=...       # openssl rand -base64 32 — invite code for staff self-registration
ADMIN_EMAILS=imjoshuahwang@gmail.com   # comma-separated additional admins; Mr. Pham is always an admin
ALLOWED_STUDENT_DOMAIN=students.esuhsd.org               # any registration outside this domain (and not an admin) is rejected
```

### 5. Deploy and verify

Once the environment variables are set and the app is redeployed:

- Registering with a non-`@students.esuhsd.org`, non-admin email should be
  rejected (enforced in `src/app/login/actions.ts`, not just the UI).
- Registering one of `ADMIN_EMAILS` without the correct `ADMIN_SETUP_CODE`
  should be rejected.
- The opportunities list, signups, and hours should now be reading from
  your real Supabase project instead of the demo data — check the Supabase
  dashboard's **Table Editor** to see rows appear as people use the site.

### Rolling back

If anything looks wrong, remove (or unset) `DATA_BACKEND` from the
environment and redeploy — the site instantly goes back to the in-memory
mock backend with zero code changes. Nothing about the Supabase project is
destroyed by doing this; you can flip back to `supabase` again later.

---

## Local development against Supabase (optional)

You don't need this for day-to-day work — the mock backend is enough for
building pages. It's useful if you want to test real database behavior
(migrations, RLS policies) before they touch the real project.

Requires Docker Desktop running.

```bash
npx supabase start        # boots a local Postgres + Auth + API stack
npx supabase db reset     # (re)applies all migrations + seed.sql
```

`supabase start` prints local URLs and keys — copy them into `.env.local`
(gitignored) alongside `DATA_BACKEND=supabase`. `npx supabase stop` shuts
the local stack down when you're done.
