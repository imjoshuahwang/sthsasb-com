# Santa Teresa ASB

Signup and volunteer-hours site for Santa Teresa High School ASB.

## Running locally

```bash
npm run dev
```

The app runs on [http://localhost:3000](http://localhost:3000).

## Release gate

Every pull request and push to `main` runs the release gate: a locked dependency
install, application lint, TypeScript check, full test suite, and production
build with `DATA_BACKEND=mock`. It uses no deployment, Vercel, or Supabase
credentials.

Run the same checks locally with Node.js 22:

```bash
export DATA_BACKEND=mock
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

## Stack

- Next.js (App Router, TypeScript, Tailwind CSS)
- shadcn/ui for base components
- Shared CSS-first UI and motion primitives with reduced-motion support

Copy `.env.example` to `.env.local` and fill in the values before running the
Gatsby bridge, Telegram deep links, or the admin tooling.
