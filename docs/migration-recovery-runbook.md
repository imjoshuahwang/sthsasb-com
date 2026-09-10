# Migration and recovery operator contract

**Status: offline evidence generation only.** The helper cannot connect to a database, run a subprocess, apply a migration, deploy, or write an evidence file. It does not authorize a hosted action. PR #29 remains locally verified but hosted-release **NO-GO** pending its separate change-control record.

## Safe invocation

The helper inventories only this checkout's canonical `supabase/migrations` directory. It emits a four-digit version and SHA-256 content hash—never a filename or SQL text. Supply a redacted JSON file containing only the ordered version strings; output goes only to standard output, so the caller must use a reviewed, access-controlled capture process.

```sh
node scripts/migration-recovery.mjs preflight --ledger /safe/redacted-ledger.json
node scripts/migration-recovery.mjs check --ledger /safe/redacted-ledger.json
```

It always reports `dryRun: true`. `--dry-run true` is accepted only for an explicit assertion; `false` or any other value is refused. Unknown, empty, repeated, malformed, and conflicting flags are refused. `--migrations` and `--output` do not exist. This prevents traversal inventories and helper-directed writes.

A hosted **label** is only an offline evidence label—not a project ID—and requires exactly one matching confirmation:

```sh
node scripts/migration-recovery.mjs preflight \
  --ledger /safe/redacted-ledger.json \
  --target hosted:approved-release \
  --confirm hosted:approved-release
```

Labels accept only lower-case letters, digits, and hyphens. The output deliberately says `hosted-label-confirmed`, not the supplied label. Invalid paths, malformed ledger JSON/versions, unsafe target strings, and all parse errors return fixed error codes without echoing operator input.

## Ledger and redaction contract

A ledger must exactly equal the ordered canonical inventory, using unique versions in the strict `0001`–`9999` format. Empty, unknown, huge/noncanonical, duplicate, reversed, or unsafe values stop. Output contains only safe numeric versions and hashes; it never serializes migration filenames, ledger source text, target labels, credentials, tokens, emails, SQL, or database rows.

The inventory rejects a symlinked repository root or canonical migrations directory, every symlink/non-regular migration entry, and paths whose resolved location is not a direct child of the resolved canonical directory. It opens files with no-follow semantics, compares pre-open, opened, and post-read metadata, and fails closed if an entry changes during hashing. Residual assumption: a trusted local filesystem must not modify an accepted regular file in place without changing observable metadata during the short read; hard links to a locally trusted file are not distinguishable from ordinary regular files. This helper is offline evidence generation, not a hostile-local-host integrity boundary.

## Structured release record

Preflight and postflight templates are deliberately incomplete records. They include structured slots for PR/base/head and migration hashes; backup/PITR receipt and UTC time; release/database/application/recovery/approval owners; UTC window; compensation identity/hash; provider mechanism/receipt; preflight/postflight; synthetic smoke; observation; stop reasons; and final decision.

Every generated template starts `release.status: "STOP"`, fields as `"unknown"`, and `finalDecision: "NO-GO"`. It cannot be used as readiness proof. A future separately approved record must fill and independently review every field, retain only redacted identifiers/timestamps/hashes/counts/statuses, and remain access-restricted.

## Wave 3 monitoring evidence boundary

Monitoring/readiness evidence is a separate, equally offline contract in `docs/monitoring-redaction-runbook.md` and `docs/evidence/wave3-ops-drill-template.md`. Its validator records only redacted receipt references and cannot establish provider settings, backup/PITR capability, or authorize hosted activity. A monitoring GO must be paired with—not replace—this ledger, backup, compensation, and forward-only recovery evidence.

## Forward-only response

Before a future authorized hosted effect, stop for missing ownership, approval, recoverable backup/isolated-restore proof, compensation, provider mechanism, ledger match, safe evidence, or green review. During a future execution stop for lock, transaction, connection, schema/grant/function, synthetic-smoke, or health uncertainty. Never edit an applied migration, hand-repair a ledger, reset a hosted database, restore production over itself, or broaden API grants. Contain the application if needed; then use a separately reviewed, ledgered forward compensating migration in a new approved window.
