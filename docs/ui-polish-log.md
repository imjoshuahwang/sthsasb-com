# UI polish pass — sthsasb.com

Sequential UI/UX polish on branch `asb-dashboard-overhaul`, started 2026-08-26.
Each item is its own commit. Evidence = a browser screenshot or a measured DOM
value at 390px and 1440px, not "should work".

Verification harness: `npx next dev -p 3204`, gstack `browse` headless Chromium,
signed in as `phamma@esuhsd.org` (admin) and a student.

## Status

| # | Item | State | Evidence |
|---|------|-------|----------|
| 1 | Horizontal scroll on phones (390px viewport → 587px document) | **done** | `document.documentElement.scrollWidth` is 390 on all 16 routes at a 390px viewport (was 587 on `/admin`, 1004 on `/admin/opportunities`) |
| 2 | Column headers scroll away on the long tables | **done** | Header pins at offset 0 in all five admin tables while 43-200 rows scroll under it |
| 3 | ~~Sidebar avatar overlapping the name~~ — not ours | n/a | The dark circle in the bottom-left of every screenshot is the Next.js dev-tools badge, which does not ship to production |
| 4 | Gatsby launcher covers table rows and card content | **done** | Rest footprint shrunk from 121px to 44px; zero text nodes now sit under it on `/me`, which previously had a date behind it |
| 5 | Long tables lose their column headers when scrolled | | |
| 6 | "Today" says "everything is signed off" when nothing ran | | |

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
