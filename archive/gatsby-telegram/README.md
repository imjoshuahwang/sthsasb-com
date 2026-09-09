# Historical chatbot / Telegram / AI archive

Archived on 2026-09-09. This directory retains the historical chatbot, Telegram signup prompt, AI bridge/API, and Open WebUI source that was formerly associated with the Gatsby website. **Gatsby remains the visible web product and its web functionality remains active.** The archive is intentionally outside `src/`, `ops/`, package scripts, and deployment configuration; `tsconfig.json` excludes `archive/` so archived TypeScript is not checked or compiled.

## Archived, not part of the current product

- `website/src/app/admin/gatsby/`: former chatbot staff page.
- `website/src/app/api/gatsby/`: former chatbot/AI bridge, OpenAPI, and management routes.
- `website/src/components/admin/gatsby-*.tsx`, `website/src/components/gatsby/`, and `website/src/lib/gatsby/`: former chatbot UI/runtime.
- `website/src/components/telegram/post-signup-modal.tsx`: former Telegram deep link and QR prompt.
- `website/ops/gatsby-chat/`: former Open WebUI compose definition.
- `website/docs/gatsby-integration.md`, `website/scripts/load-test.mjs`, and `website/glm.md`: historical bridge/runtime documentation and support files.

The live Gatsby website keeps its branding, ordinary ASB/Supabase functionality, calendar QR functionality, and `qrcode.react`. No applied Supabase migrations, tables, policies, or historical rows were changed or reversed.

## Current production architecture

Gatsby is a web product released from GitHub and hosted on **Vercel with Supabase**. It has no chatbot, AI, Telegram, Open WebUI, VPS, DigitalOcean, or Mac Mini runtime. The DigitalOcean subscription is canceled; there is no VPS or sidecar shutdown follow-up for this archive.

The retired environment names are not required by the active website. No historical chatbot/Telegram/AI provider action is pending as part of this archive.

## Exact restoration

1. Restore the archived paths to the repository root with `git mv` (or revert this archive change): `website/src/` back to `src/`, `website/ops/gatsby-chat` back to `ops/gatsby-chat`, `website/docs/gatsby-integration.md` back to `docs/`, `website/scripts/load-test.mjs` back to `scripts/`, and `website/glm.md` back to the root.
2. Restore the Telegram modal import/state flow in `src/components/cards/signup-button.tsx`, the former chatbot route/revalidation references, and only the historical environment names that restoration requires.
3. Remove `archive` from `tsconfig.json` exclusions, run the normal local checks, and deploy through the normal GitHub → Vercel release path.

No secret values or `.env` files belong in this archive.
