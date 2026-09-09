# Gatsby / Telegram archive

Archived on 2026-09-09. This directory retains the retired Gatsby assistant, Telegram signup prompt, Open WebUI sidecar definition, bridge API, tests, prompt, documentation, and load test in their former website-relative layout. It is intentionally outside `src/`, `ops/`, package scripts, and deployment configuration; `tsconfig.json` excludes `archive/` so archived TypeScript is not checked or compiled.

## Disabled locally

- `website/src/app/admin/gatsby/`: former staff assistant page.
- `website/src/app/api/gatsby/`: former chat, bridge, OpenAPI, and management routes.
- `website/src/components/admin/gatsby-*.tsx`, `website/src/components/gatsby/`, and `website/src/lib/gatsby/`: assistant UI/runtime.
- `website/src/components/telegram/post-signup-modal.tsx`: former Telegram deep link and QR prompt.
- `website/ops/gatsby-chat/`: former Open WebUI sidecar compose file.
- `website/docs/gatsby-integration.md`, `website/scripts/load-test.mjs`, and `website/glm.md`: bridge/runtime documentation and support files.

The live website keeps its Gatsby branding, ordinary ASB/Supabase functionality, calendar QR functionality, and `qrcode.react`. No applied Supabase migrations, tables, policies, or historical rows were changed or reversed.

## Production follow-ups — not performed by this branch

1. Deploy this reviewed change, then remove the five retired Vercel environment names: `GATSBY_SHARED_SECRET`, `GATSBY_CHAT_URL`, `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, `OPENROUTER_API_KEY`, and `OPENROUTER_MODEL`.
2. Stop, disable, and mask the separate VPS `abby.service`, `abby-nightly.service`, and `abby-nightly.timer` after explicit approval. This repository change does not touch that separate bot checkout or any running service.
3. On the confirmed Open WebUI host, run `docker compose --env-file .env down` without `-v`; retain the named volume and the secret file for rollback.
4. Perform only an approved read-only Supabase/log review for post-cutover Gatsby activity. Do not delete migrations or historical data.

## Exact restoration

1. Restore the archived paths to the repository root with `git mv` (or revert this archive change): `website/src/` back to `src/`, `website/ops/gatsby-chat` back to `ops/gatsby-chat`, `website/docs/gatsby-integration.md` back to `docs/`, `website/scripts/load-test.mjs` back to `scripts/`, and `website/glm.md` back to the root.
2. Restore the Telegram modal import/state flow in `src/components/cards/signup-button.tsx`, the admin Gatsby revalidation entry, and the retired navigation/comment references as needed.
3. Remove `archive` from `tsconfig.json` exclusions, restore the five environment-name examples and real values from the approved secret store, then run the normal local checks and deploy.
4. Only after the website is restored and approved, unmask/enable/start the separately managed VPS services and, if wanted, recreate Open WebUI from the preserved compose data and volume.

No secret values or `.env` files belong in this archive.
