# Santa Teresa ASB

Signup and volunteer-hours site for Santa Teresa High School ASB.

## Running locally

```bash
npm run dev
```

The app runs on [http://localhost:3000](http://localhost:3000).

## Stack

- Next.js (App Router, TypeScript, Tailwind CSS)
- shadcn/ui for base components
- [beUI](https://beui.dev) for animated/motion components (registry namespace `@beui`, requires the `motion` package)

Copy `.env.example` to `.env.local` and fill in the values before running any feature that talks to Google Sheets, Telegram, or the admin tooling.

For the Gatsby workspace, set `STHS_GOOGLE_DRIVE_URL` to the shared Santa
Teresa ASB Drive folder. Without it, the visible Drive shortcut safely opens
Google Drive but cannot know the district's shared-folder URL.
