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
| 2 | Sidebar footer: avatar overlaps the name and email | | |
| 3 | Sidebar footer renders as a floating orphan circle on mobile | | |
| 4 | Gatsby launcher covers table rows and card content | | |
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
