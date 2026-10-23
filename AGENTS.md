<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Gatsby map

Gatsby is the Santa Teresa HS ASB hours app (sthsasb.com).

Read order: `northstar.md` and `CONTEXT.md` (when present), `docs/adr/README.md` (live decisions), then the GitHub issue you were given (`gh issue view N`).

- `src/app`: routes, server actions, API handlers
- `src/components`: UI (Daisy tokens, light only)
- `src/lib/data`: data layer (Supabase and mock); `src/lib/actions`: action plumbing
- `src/lib/auth`, `src/lib/ops`: sign-in and operational events
- `supabase/`: migrations; `docs/`: runbooks and `schema-contract.md`
- `tests/*.test.mjs`: node contract tests; `src/**/__tests__`: vitest; `smoke/`: Playwright

Checks: `npm run lint && npm run typecheck && npm test` (`npm run smoke` for Playwright).
CI down? `scripts/merge-pr.sh N` (rebase, `npm run ci` in a clean worktree, posts the `local-ci` status, squash-merges on green).
