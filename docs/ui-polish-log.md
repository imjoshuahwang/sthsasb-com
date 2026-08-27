# UI polish pass — sthsasb.com

Sequential UI/UX polish on branch `asb-dashboard-overhaul`, started 2026-08-26.
Each item is its own commit. Evidence = a browser screenshot or a measured DOM
value at 390px and 1440px, not "should work".

Everything below is shipped and committed. The final check was a sweep of all
19 routes at both viewports: no page overflows its viewport and every page still
renders its `<h1>`.

Verification harness: `npx next dev -p 3204`, gstack `browse` headless Chromium,
signed in as `phamma@esuhsd.org` (admin) and a student.

## Status

| # | Item | State | Evidence |
|---|------|-------|----------|
| 1 | Horizontal scroll on phones (390px viewport → 587px document) | **done** | `document.documentElement.scrollWidth` is 390 on all 19 routes at a 390px viewport (was 587 on `/admin`, 1004 on `/admin/opportunities`) |
| 2 | Column headers scroll away on the long tables | **done** | Header pins at offset 0 in all five admin tables while 43-200 rows scroll under it |
| 3 | ~~Sidebar avatar overlapping the name~~ — not ours | n/a | The dark circle in the bottom-left of every screenshot is the Next.js dev-tools badge, which does not ship to production |
| 4 | Gatsby launcher covers table rows and card content | **done** | Rest footprint shrunk from 121px to 44px; zero text nodes now sit under it on `/me`, which previously had a date behind it |
| 5 | A dead link and a thrown error both dump you on Next's stock screen | **done** | `/admin/nope` renders the app's own 404 with two ways out; a probe route that throws renders the error screen with a retry and a reference number, HTTP 500 |
| 6 | "Today" says "everything is signed off" when nothing ran | **done** | Three states verified live: "nothing was scheduled · 4 older still waiting", "4 still to check off", "everything on this day is signed off · 4 older still waiting" |
| 7 | Keyboard focus on the eight search boxes is almost invisible | **done** | Rest-to-focus contrast measured 1.4:1 before, 7.1:1 after; ring thickness 1px → 2px |
| 8 | Clicking a nav item gives no sign anything happened | **done** | Clicked "Audit" and sampled the rail every 10ms: exactly one spinner, on that link, zero at rest |
| 9 | On a phone the tables are cut mid-column with no sign they scroll | **done** | At 390px: right shadow at the start, left shadow at the end. At 1440px, where the tables fit: zero shadows on all three |

## 1 — Horizontal scroll on phones

**What was wrong.** On a phone you could swipe sideways off the dashboard into
600px of blank white page. Two separate causes, both invisible on a laptop:

- **The decision cards on `/admin`.** Each card is a grid item, and a grid item
  is sized by its content unless you tell it otherwise (`min-width: auto` is the
  CSS default). The card's one-line label — "3 pending requests will be tabled —
  no club activation on file" — never wraps, so instead of being truncated by
  the column it *widened* the column, and the page with it. Same thing on the
  "Coming up" and "Top contributors" cards, 2px each.
- **The opportunities table.** The table is meant to scroll inside its own box.
  But the screen-reader-only labels on the row checkboxes are absolutely
  positioned, and the box wasn't a positioning context, so those invisible
  labels anchored themselves to the *page* at the far right edge of a 980px-wide
  table and dragged the page out to 1004px. Nothing you could see; the scrollbar
  was the only symptom.

**The fix.** `min-w-0` on the cards so the column governs the text instead of the
text governing the column, and `relative` on all five hand-rolled table scrollers
so hidden labels stay inside the box they belong to.

**Evidence.** Measured across all 16 routes at 390x844: every one now reports a
390px document width. `/admin` was 587, `/admin/opportunities` was 1004.

## 2 — Column headers that stay put

**What was wrong.** The roster is 40 rows and the audit log is 200. Scroll past
the fold and the header row is gone, so a bare `4` in the sixth column stops
meaning anything — you have to scroll back to the top to remember whether that
column is hours or signups, then find your row again.

**The fix.** All five admin tables (roster, audit, paperwork, opportunities,
club standings) now scroll inside their own box with the header pinned to the
top of it, sharing one set of classes in `src/components/admin/table-shell.ts`.

Two things had to be true for that to work. The header needed an *opaque*
background — the old `bg-muted/40` would have let rows read through it as they
slid underneath. And the box needed a height cap: `overflow-x: auto`, which
these tables need because they're wider than a phone, silently forces
`overflow-y: auto` too, and an unbounded box never scrolls, so a pinned header
would have been pinned to something that slides away anyway. The cap is
`100dvh - 13rem`, which leaves the page title and the filter row above it.

The rule under the header is an inset shadow rather than a border, because a
border on a sticky cell drifts a pixel during subpixel scrolling and flickers.

**Evidence.** Scrolled each of the five tables 400px and measured the header's
offset from the top of its scroll box: 0 on all five. Screenshots of the roster
and audit tables mid-scroll show the header in place with rows moving under it.

## 3 — The floating circle in the corner is not ours

Worth writing down because it cost a diversion: every screenshot shows a dark
circle overlapping the account name in the bottom-left of the sidebar. It looks
exactly like a broken avatar. It's the Next.js dev-tools badge, injected by
`next dev` into a `<nextjs-portal>` element. It does not exist in a production
build. The sidebar footer is fine.

## 4 — A launcher that stops sitting on the data

**What was wrong.** The Gatsby button is fixed to the bottom-right corner of
every page, and it was a full-width black pill: sparkle, the word "Gatsby", and
a ⌘J key cap. On `/me` it was parked directly on top of the date of the last row
of the hours history — you could see "Aug" and then a black pill. Same story on
the roster, where it covered a "Last signup" cell.

**The fix.** It rests as a 44px circle showing only the sparkle, and grows into
the full labelled pill on hover or keyboard focus. The width animates through a
`0fr → 1fr` grid track, which interpolates to the label's own width — plain
`width: auto` can't be animated.

Touch devices have no hover, so on a phone it simply stays small, which is where
the occlusion mattered most anyway. `aria-label="Ask Gatsby"` and the ⌘J
shortcut are unchanged, so nothing about how you reach it moved.

**Evidence.** Measured on `/me`: 121px wide at rest before, 44px after. Queried
every leaf text node in `<main>` intersecting the button's rest footprint — one
before (the `Aug 5, 2026` cell), zero after. Screenshots of both states.

## 5 — Real screens for a dead link and a broken page

**What was wrong.** `/admin/nope` gave Next's stock 404: the characters `404`, a
divider, and "This page could not be found.", in a system font, floating in the
middle of the page with no link anywhere on it. And there was no error boundary
at all, so any thrown error meant a blank screen in production — no explanation,
no way back, and no clue whether the thing you'd just saved had saved.

**The fix.** `src/app/not-found.tsx` and `src/app/error.tsx`, both in the app's
own type and both inside the shell, so the rail is still there to click.

The 404 says the link is probably stale and points at ⌘K, which searches
everything by name and is the fastest route to whatever they were looking for.

The error screen answers the three questions someone actually has: whose fault
was it (ours), was my work lost (no — hours, signups and attendance are all
written before a page renders), and what now (try again; twice means report it).
It prints Next's `digest` on screen as a reference number, because that hash is
the only handle Mr. Pham can quote to whoever reads the logs, and it is no use
to him in a console he will never open.

**One Next 16 gotcha, worth knowing.** The retry callback is now `retry`, not
`reset`. `reset` still exists but only clears the boundary's state *without*
refetching, so on a server-render failure it re-throws immediately and the
button looks broken. Confirmed against
`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md`.

**Evidence.** `/admin/nope` screenshotted showing the new page. For the error
screen, a throwaway route that throws was added, hit, screenshotted (HTTP 500,
reference `2164337336` on screen), and deleted — `/probe-error` is back to 404.

## 6 — "Verify attendance" telling Mr. Pham he was done when he wasn't

**What was wrong.** The subtitle had two states where it needed three. On a day
with no shifts at all it said *"everything on this day is signed off"* — a clean
bill of health for a day that never happened. Worse, it said that while four
unverified students from earlier in the week sat listed directly underneath it,
under the heading "Still unverified from earlier". The one screen whose whole
job is to stop hours going uncredited was the screen telling him there was
nothing to do.

**The fix.** Nothing scheduled now reads "nothing was scheduled", and the count
of older unverified students is appended to the subtitle whenever there are any,
in every state.

**Evidence.** Three dates checked live: Aug 27 (empty day) → "nothing was
scheduled · 4 older still waiting"; Aug 24 (a shift, unverified) → "4 still to
check off"; Aug 5 (a shift, verified) → "everything on this day is signed off ·
4 older still waiting".

## 7 — Focus you can actually see on the search boxes

**What was wrong.** Every button in the app announces keyboard focus with a 3px
accent ring — that part was fine. The eight search boxes did not. Their focus
state moved a 1px ring from `#e8e8e8` to 25%-opacity black, which composites to
about `#c3c3c3` on white. That is a **1.4:1** contrast between the focused and
unfocused states; WCAG 2.2's focus-appearance rule asks for 3:1 and at least a
2px perimeter. In practice, tabbing into the roster search looked like nothing
had happened.

**The fix.** Those rings go to 2px at 70%-opacity black — about `#4d4d4d`, which
is **7.1:1** against the `#e8e8e8` rest state. Deliberately monochrome rather
than borrowing the buttons' blue: these are quiet chrome, and the palette is one
tonal family on purpose. Applied to all eight — roster, hours, audit, paperwork,
tasks, the opportunity board filter, the messages composer and the Gatsby
console.

**Evidence.** Tabbed there with real key presses (not programmatic focus, which
does not always trigger `:focus-visible`), read the computed box-shadow —
`0 0 0 2px oklab(… / 0.7)` — and screenshotted the focused field.

## 8 — Telling you the click landed

**What was wrong.** Click "Roster" and nothing happens until the page arrives.
No highlight moves, no spinner, nothing. Locally the server render is 30-100ms
so you'd never notice — but every page here reads the session cookie, which
makes every route dynamic, which means none of them can be fully prefetched and
the click always waits on a real round trip. Against a database over school wifi
that is long enough that clicking again feels like the right move, and the
second click is what produces the double navigation.

**The fix.** The nav item's icon becomes a spinner while its own link is
loading. `useLinkStatus` — from `next/link`, not `next/navigation` — reports the
pending state of the `<Link>` it is rendered inside, so the item you clicked
spins and the other eleven sit still. No layout shift: the spinner is the same
16px box the icon was.

**Evidence.** Clicked "Audit" and sampled the rail every 10ms across the
navigation: peak of exactly one spinner, on the Audit link, and zero at rest.

## 9 — Saying which way there is more table

**What was wrong.** These tables are 720-980px wide and a phone is 390. On a
phone the last column is simply cut at the edge — the roster's "Last signup"
header reads `Pe` and stops. A cut-off column looks exactly like a column that
ends there, so nobody swipes, and on a phone the roster looks like it has four
columns instead of seven.

**The fix.** `TableScroller` in `src/components/admin/table-shell.tsx` now wraps
all five tables and draws a soft shadow on whichever edge has more table past
it. Conditional, not decorative: reaching the end of the table is something you
can see, not something you find out by trying.

It re-measures on scroll and through a `ResizeObserver` on both the box and the
table, because the two things that change the answer — filtering the roster,
which changes the table's width, and collapsing the rail, which changes the
box's — neither fires a scroll event. The end check carries 1px of slack, since
fractional layout widths mean `scrollLeft` rarely lands exactly on its maximum
and the shadow would otherwise stick on forever.

**Evidence.** At 390px on the roster: right shadow only at the start, left
shadow only at the end. At 1440px, where all three tables fit: zero shadows, so
no false promise of content that isn't there.

**One bug this caused, caught by the sweep and fixed.** Adding the wrapper broke
`/admin/paperwork` on a phone — 776px of document in a 390px viewport. The
automatic-minimum-size rule that started all of this has an exemption for boxes
whose own overflow is already scrollable, which the inner scroll box qualifies
for and the new outer wrapper did not. So the wrapper took the table's full
760px and dragged the page with it. `min-w-0` on the wrapper, and the
19-route x 2-viewport sweep is clean again.

## What is still open

Found and deliberately not built this pass, in rough order of value:

1. **Seven columns is the wrong shape for a phone.** The tables now tell you
   they scroll sideways (#9), which is a signpost, not a fix. The roster on a
   390px screen would be better as one card per student than as a table you
   swipe. That is a layout redesign, not polish, so it wants a decision first.
2. **Dark mode is half-wired.** `globals.css` carries a full `.dark` token set,
   but nothing ever adds the class and there is no `prefers-color-scheme` rule,
   so a phone in dark mode gets the full white app. Either finish it or delete
   the tokens; leaving it looks like a bug to the next person who reads the CSS.
3. **No `loading.tsx` anywhere.** Deliberate for now: renders are 30-100ms
   against the in-memory store, and a skeleton that flashes for 40ms is worse
   than none. Revisit when Supabase is behind these pages — that is the point
   where a route-level fallback beats the nav spinner shipped in #8.
4. **The signup heat map has no axis.** Twelve weeks of cells with no month or
   weekday labels, so a busy cell can't be dated without hovering it.
5. **The calendar's Shifts / Tasks / Meetings toggles carry no `aria-pressed`.**
   They read correctly as filters to the eye and as three plain buttons to a
   screen reader.
