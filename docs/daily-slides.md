# Daily ASB slide deck

One button on `/admin` builds today's agenda deck in Google Slides and hands
back a link Mr. Pham can present from immediately.

## What lands on the deck

Everything is derived from the site's own data at the moment the button is
pressed (`src/lib/slides/deck.ts`), and any section with nothing in it is
skipped rather than shown empty:

| Slide | Source |
| --- | --- |
| **Today** | Opportunities starting today, in time order, with room. |
| **Announcements** | Active announcements (posted on `/admin`, expire on their own date). |
| **Countdown** | The next 3 upcoming events, as "N days" / "tomorrow". |
| **Sign up** | Open opportunities in the next 7 days that still have spots. |

"Today" is a school-calendar day in `America/Los_Angeles`, so the deck doesn't
flip over to tomorrow at 5pm the way a UTC date would.

## Setup

The Sheets export and the slide builder share one Google service account.

| Env var | Required | What it is |
| --- | --- | --- |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | yes | The service account's `client_email`. |
| `GOOGLE_PRIVATE_KEY` | yes | Its `private_key` (PEM). `\n` escapes are un-escaped automatically. |
| `SLIDES_TEMPLATE_ID` | no | Mr. Pham's standardized STHS ASB deck. |
| `SLIDES_FOLDER_ID` | no | Drive folder each day's deck is created in. |
| `SLIDES_SHARE_WITH` | no | Comma-separated emails granted writer. Defaults to `ADMIN_EMAILS`. |

Without the two required vars the button doesn't error out mid-flight — it
returns "Google isn't connected yet" and points here.

### Getting the template id

Open the template deck in Google Slides. The URL is
`https://docs.google.com/presentation/d/<THIS_PART>/edit` — that's the id.
**Share the template with the service account's email as Editor**, or the copy
call comes back 403.

### Using placeholder tokens (optional)

If the template contains any of these tokens, they're replaced with the same
content the generated slides carry — useful for a title slide that should read
"Thursday, August 27" without an extra slide appearing:

```
{{DATE}}  {{TODAY}}  {{ANNOUNCEMENTS}}  {{COUNTDOWN}}  {{OPPORTUNITIES}}
```

A template that uses none of them is fine; replacement is a no-op.

## Why the deck must be shared

Files created by a service account are **owned by the service account**, which
is not a human and has no Drive UI. Without `SLIDES_SHARE_WITH` (or
`ADMIN_EMAILS` as the fallback), the deck exists but nobody can open it. Each
address is granted separately and a bad address is reported as a warning
instead of losing the whole deck.

## Fallbacks, and what they mean

- **No `SLIDES_TEMPLATE_ID`** — a plain presentation is created instead of a
  copy. The content is identical; only the branding is missing.
- **Template master has no title-and-body layout** — the generator falls back
  to blank slides with explicitly-placed text boxes and warns you. The deck is
  complete either way.

## Where the code is

- `src/lib/slides/deck.ts` — decides what goes on the deck (pure, no network).
- `src/lib/slides/google.ts` — Slides + Drive REST calls.
- `src/lib/slides/generate.ts` — orchestration, sharing, fallbacks.
- `src/lib/google/token.ts` — the service-account token, shared with the Sheets export.
- `src/app/admin/slides/actions.ts` — the admin-gated Server Action behind the button.
