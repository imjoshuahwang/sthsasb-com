# Wave 5 report — red-team auth, contention, and browser QA

## Outcome

Wave 5 completed as a report-only validation pass. The three required detailed reports are in `.context/wave5/`:

- `5a-red-team.md`
- `5b-load-test.md`
- `5c-qa.md`

No product source was changed.

## Evidence

```text
# 200 concurrent board requests
HTTP codes: 200 x 200
p50: 6.244690s
p95: 6.395540s
max: 6.409373s

# 200 concurrent unique signups for one capacity-10 event
HTTP codes: 200 x 200
confirmed: 10
waitlist: 190
unique waitlist positions: 190
p50: 1.736284s
p95: 2.006776s
max: 2.040985s

# post-run admin UI
10/10 confirmed · 190 waitlisted
```

Auth checks confirmed a generic unknown-credential response and that sign-out blocks direct and Back-history access to `/admin` by redirecting to `/login?next=/admin`.

## Result

No confirmed application defect appeared in the inspected desktop/mobile and route sweep. The result is `DONE_WITH_CONCERNS`, rather than an unconditional sign-off, because separate student/staff browser sessions, several registration edge cases, expiry simulation, and an explicit visible rate-limit response were not independently verified. See the individual reports for exact scope and screenshots.

## Push verification

```text
$ git fetch origin main && git merge origin/main --no-edit
# exit 0; merged origin/main as d54ac9e

$ npx tsc --noEmit
# exit 0

$ npx eslint src/
# exit 0

$ git diff --check
# exit 0

$ npm run build
# exit 0; Next.js 16.3.2, 46 static pages generated

$ gstack-redact --from-file codex-report.md --repo-visibility private --json
# exit 0; HIGH 0, MEDIUM 0, LOW 0, WARN 0
```

The repository has no `VERSION` or `CHANGELOG.md`; the existing `package.json`
version is `0.1.0`. No application test runner is configured in this checkout.
