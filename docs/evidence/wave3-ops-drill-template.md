# Wave 3 operations and isolated recovery evidence template

**Status: provisional, redacted, and fail-closed.** This is not provider proof and cannot authorize production configuration, recovery, deployment, or a GO decision. Keep the controlled record access-restricted for at most 90 days; do not put it in this repository.

Use opaque controlled-record references only (for example, `OPS_PRIMARY`, `BACKUP-001`). Never record names/emails, project URLs or IDs, keys, tokens, dashboard exports/screenshots, request bodies, SQL, database rows, error text, or log payloads.

## Required controlled record

Record: explicit `evaluatedAtUtc` and `evidenceCreatedUtc`; named operations, recovery, technical, and privacy owner references plus escalation-policy reference; Vercel and Supabase tier/settings receipt references and proof UTCs; event allow-list `gatsby.ops.v1` review receipt/UTC; retention/sampling confirmation (application <=14 days, Supabase <=7 days where configurable, evidence <=90 days); correlation-key lifecycle receipt/version/rotation date/seven-day overlap (never the key); backup/PITR receipt, point UTC, and proof UTC; RPO 24 hours/RTO 8 business hours **provisional**; isolated restore receipt, start/completion UTC, exact elapsed seconds, and cleanup receipt; synthetic alert drill/review UTCs and false-positive review receipt; approval receipt/UTC; approved execution window, execution, smoke, and observation UTCs; disable and re-enable synthetic-test receipts; final approver/UTC/rationale receipt and GO/NO-GO.

All timestamps must be canonical UTC (`YYYY-MM-DDTHH:mm:ssZ` or millisecond form), not offsets/local time, and must be real calendar instants. The evaluator is deterministic: it uses the record's explicit evaluation time, never a hidden clock. Conservative freshness caps are: backup point/proof <=24 hours; provider and allow-list proof <=90 days; alert and restore drills/reviews <=90 days; evidence record <=90 days. No required evidence may be future-dated. Ordering must be evidence creation, backup point/proof, restore drill, approval, execution window/execution, smoke, observation, final decision, evaluation; provider, allow-list, and alert proof/review must also precede approval. The execution window cannot exceed the provisional 8-hour RTO.

Generate only to stdout and validate only from stdin:

```sh
node scripts/monitoring-readiness.mjs template
cat controlled-redacted-record.json | node scripts/monitoring-readiness.mjs validate
```

The validator is permanently offline: it has no provider, network, subprocess, write, output-path, or record-path option. Validation input is capped at 16,384 UTF-8 bytes while read. Empty, truncated, oversized, malformed, non-object, read-error, unknown/missing/malformed/unsafe, stale, future, or incoherent input produces exactly one fixed JSON `STOP` / `NO-GO` response on stdout and a nonzero exit, without echoing input. A GO result confirms bounded record shape, freshness, and ordering only; it never claims Vercel/Supabase configuration or backup/PITR capability.
