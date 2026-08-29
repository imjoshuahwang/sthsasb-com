# Handoff: sthsasb.com ship-today MVP

Source plan: `.context/attachments/SgsL2g/rebrand-color-is-a-curried-hamming.md`
Branch: `gatsby-asb-manager-overhaul-v1` (workspace `bandung`). Nothing committed —
working tree has the changes below, uncommitted, per "ask before any push/merge."

## Done and verified (real browser against `npm run dev`, mock backend)

**Wave A — auth core.** New: `src/lib/auth/session.ts` (signed cookie,
scrypt-independent HMAC), `src/lib/auth/password.ts` (scrypt hashing),
`src/lib/auth/redirect.ts` (safe-redirect + role-redirect resolver),
`src/app/login/actions.ts` (register/signIn/signOut), `supabase/migrations/0004_accounts.sql`.
Rewrote `src/lib/auth/index.ts` to verify only the signed cookie. Deleted the
old mock-OAuth `api/auth/mock/route.ts` and `lib/auth/supabase-auth.ts`.
`DataAPI` gained `getAccount`/`createAccount`/`setAccountPassword`, implemented
in both `mock.ts` (dev seeds `asb-dev` for the two admin emails) and `supabase.ts`.

**Wave B1 — login UI + redirect unification.** New tabbed login card
(`src/app/login/login-card.tsx`, honest labels, no fake Google button),
`signup-button.tsx`/`me/page.tsx` unified on `?next=`, `sign-out-button.tsx`
now calls the `signOut()` action directly.

**Wave B2 — admin password reset.** `src/components/admin/password-reset-card.tsx`
+ `resetPasswordAction` in `src/app/admin/hours/actions.ts`, rendered on
`/admin/hours`. Verified: reset works, old password fails, new password
works, audit row shows "Password reset for ..." at `/admin/audit`.

**Wave B3 — rebrand.** `globals.css` primary/ring/sidebar tokens →
muted burnt orange `#a8571a`, foreground/heading tokens → deep navy
`#10203a`. Opportunity swatch default reordered to orange
(`src/components/admin/opportunity-colors.ts`), default color propagated
through `mock.ts` seeds, `supabase/migrations/0001_init.sql`,
`supabase/seed.sql`, and `api/gatsby/manage/route.ts`. `themeColor` moved to
a proper `viewport` export in `layout.tsx` (this Next version warns/rejects
it inside `metadata`). Screenshotted home/login/admin/admin-hours/me — all
clean, no leftover blue.

**Also fixed (pre-existing, unrelated, was blocking `npm run build`):**
`api/gatsby/manage/route.ts:43` was missing `category` on `createOpportunity`
— added `category: ""`.

**Wave C — click-through QA (DONE, 2026-08-28).** Both journeys walked end to
end in a real browser against `npm run dev` (mock backend), with screenshots at
every step. Everything below was exercised, not read:

*Student journey.* Registered `atran12@students.esuhsd.org` from the Create
account tab → landed signed in on `/` with the name in the nav. Browsed the
board, flipped the HOCO Poster Painting card, hit Sign Up → post-signup
Telegram modal rendered with a working QR, card flipped to "You're confirmed",
and the board revalidated from "10 of 10 spots left" to "9 of 10" in the same
round trip. `/me` showed the signup plus the seeded 6h of history. Cancel from
`/me` removed the signup, toasted "Signup cancelled.", and left hours untouched.

*Pham's journey.* Signed in as `phamm@esuhsd.org` / `asb-dev` → redirected
straight to `/admin`. Created "QA Test — Library Cleanup" (Sep 4, 3-5 PM,
Library, 5 spots, 2h) from the New opportunity dialog — toast confirmed, row
appeared in the grid with the burnt-orange default swatch, and the time
round-tripped correctly through the `datetime-local` inputs. Confirmed
attendance both ways: the Triage deck ("Alex Tran marked present", deck
advanced, counter 9 → 8) and the Signups roster checkbox ("Alex Tran attended
— +3h awarded"). Both credits landed: Alex went 6h → 8h → 11h on `/admin/hours`,
on the student's own `/me` (with source "attendance"), and on `/leaderboard`
(Top earner 11h).

*CSV export.* Verified by intercepting the Blob rather than trusting the
button, so the actual bytes were read. `/admin/hours` produced
`asb-hours-2026-08-28.csv` with `name,email,grade,totalHours` and the
freshly-credited 8h for Alex Tran. `/admin/signups` produced
`asb-signups-<id>-2026-08-28.csv` with `attended: yes` on the row just marked.

*Also checked.* Every admin tab renders (Dashboard, Triage, Opportunities,
Signups, Hours, Clubs, Gatsby, Audit) and `/leaderboard`, `/clubs`, `/o/[id]`.
The audit log captured all five QA actions with correct actor attribution —
student email for the account/signup rows, admin email for the create and both
attendance credits. Bogus opportunity id → 404. The `draft` opportunity
(Homecoming Dance Cleanup) → 404 for a signed-in student, so drafts are not
reachable by URL guessing. A signed-in student hitting `/admin/clubs` landed on
`/` rather than looping — the ERR_TOO_MANY_REDIRECTS fix holds. No live console
errors and no failed network requests on any page.

**One real bug found and fixed by this pass:** every page scrolled sideways on
a phone. At a 375px viewport the document was 459px wide — 84px of horizontal
overflow. Cause: the mobile nav's second row holds five `whitespace-nowrap`
links (four nav links + "STHS Drive") that can't shrink or wrap, so they pushed
the whole document wider. Fixed in `src/components/shell/nav-bar.tsx` by adding
`overflow-x-auto sm:overflow-x-visible` to that `<nav>` — the same idiom the
category tab strip in `opportunity-board.tsx` already uses. Verified: document
is now exactly 375px, the nav row scrolls within itself and "STHS Drive" is
still reachable, and desktop (1280px) is byte-identical to before. This matters
because students are the phone users.

`npx eslint src` and `npm run build` both pass clean with that change in.

**Two things worth Josh's eyes, not fixed (judgment calls, not defects):**
1. On `/login`, the card heading stays "Sign in" when the "Create account" tab
   is selected — so a student registering sees a form titled "Sign in". The
   heading is a `CardTitle` in the server component (`login/page.tsx:26`) while
   the tab state lives in the client component, so fixing it means either
   dropping the redundant title (the tab strip right below already names both
   modes) or lifting the tab state. Both are copy/design calls, so I left it.
2. `ACTIVE_WINDOW_DAYS = 7` means an opportunity created more than 7 days out
   never appears on the student board — it goes straight into the "Later" group
   inside the Archive drawer. I hit this live: "QA Test — Library Cleanup"
   created for Sep 4 at 2:55 PM on Aug 28 was 7 days + 5 minutes out and landed
   in Archive. Pham planning a Homecoming event three weeks ahead will think
   the create silently failed. Working as designed, but the design may be wrong.

**Wave C — red team (done last session).** Every one of these was actually
exercised against the running dev server, not just read from code:
- Forged/tampered `asb_session` → rejected (both via unit test and a live
  cookie injected into the browser against `/me`).
- Expired session → rejected (live cookie test).
- `next=//evil.com` and `next=https://evil.com` → both ignored, lands on `/`.
- Duplicate registration (exact email, and case/whitespace variant of the
  same email) → rejected, no twin account created.
- Wrong-domain registration, including the `x@students.esuhsd.org.evil.com`
  suffix trick → rejected (domain check is exact-match, not `endsWith`).
- Admin-email registration without `ADMIN_SETUP_CODE` → rejected outright
  (code is unset in this dev environment).
- Lockout: 10 failed sign-ins → 11th attempt (even with the *correct*
  password) returns "Too many attempts, try again in 15 minutes."
- `/api/auth/mock` → 404 on GET and POST.
- **Direct POST to an admin server action as a signed-in student** — this
  is the rigorous one: extracted the real Next.js action-id from
  `.next/dev/server/app/admin/hours/page/server-reference-manifest.json`,
  then from the *browser's own JS context* (so the real httpOnly session
  cookie rides along, same as a student opening devtools) POSTed directly
  to `resetPasswordAction` bypassing the UI entirely. Server responded
  `{"ok":false,"error":"Not signed in as an admin."}` — the `requireAdmin()`
  check at the top of every admin action holds regardless of transport.

**One real bug found and fixed by this pass:** a signed-in non-admin
visiting any `/admin/*` URL hit `ERR_TOO_MANY_REDIRECTS`. Cause:
`admin/layout.tsx` redirects non-admins to `/login?next=/admin`, and the
login page's "already signed in → redirect to `next`" logic honored that
`next` blindly, bouncing them straight back to `/admin`, forever. Fixed by
adding `resolveRedirect(next, isAdmin)` in `src/lib/auth/redirect.ts`, which
refuses to send a non-admin to anything under `/admin`. Both `login/page.tsx`
and `login/actions.ts` now go through it. Verified fixed live.

`npx eslint src && npm run build` pass clean as of the last run this session.

## Not done yet

**Wave C, remainder:**
- Josh's own click-through on localhost (needs Josh). Everything else in
  Wave C is done — see the Wave C section above.

**Wave D — go-live.** Entirely undone, and needs Josh at the keyboard for
the Supabase/Vercel dashboard steps regardless:
1. Create the Supabase project (supabase.com → New project `sthsasb`).
2. Run `0001_init.sql` → `0002_gatsby_manager.sql` →
   `0003_triage_and_standings.sql` → `0004_accounts.sql` in the SQL Editor,
   in that order.
3. Collect Project URL / anon key / service_role key.
4. Generate 4 secrets: `AUTH_SECRET`, `ADMIN_SETUP_CODE`,
   `GATSBY_SHARED_SECRET`, `EXPORT_CRON_SECRET` (`openssl rand -base64 32` each).
5. `vercel login` + `vercel link`, set Production env vars (listed in the
   plan file).
6. **Ask Josh before any push/merge or `vercel deploy --prod`.** Commit the
   work on this branch first (nothing is committed yet).
7. Prod smoke test per the plan's 8-step checklist.
8. Josh/Pham create real opportunities, share the URL.

## How to resume

Read the plan at `.context/attachments/SgsL2g/rebrand-color-is-a-curried-hamming.md`
for full context, then this file for what's actually done vs. claimed. Start
a fresh chat and pick up at Wave D — go-live. Wave C is complete apart from
Josh's own click-through.

Note: the QA above mutated the in-memory mock store (an `atran12` account, the
"QA Test — Library Cleanup" opportunity, and two attendance credits). All of it
vanishes when the dev server restarts; nothing was written to a real database.
