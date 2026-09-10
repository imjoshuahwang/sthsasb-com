# Monitoring, redaction, and recovery operator runbook

**Status: reversible planning and offline evidence only.** No provider is configured by this repository. All policy defaults below are **provisional pending privacy/owner approval**. Incomplete or unknown evidence is STOP / NO-GO.

## Boundary and data rules

Operational events use schema `gatsby.ops.v1`: allow-listed auth, database, migration, admin-mutation, and recovery names/outcomes only; route templates and normalized error classes only. Never collect/export email, name, student ID, password/invite code, cookie/JWT/session/CSRF token, Authorization/Cookie header, IP, body, database row, free text, SQL, provider error, stack, full URL/query, or Supabase project URL/key. Product `audit_log` is not monitoring evidence.

Retention/sampling defaults: application operational logs <=14 calendar days, Supabase logs <=7 days if configurable, redacted evidence <=90 days; sample expected auth denials first per correlation/name per 15 minutes; retain failures/throttles/recovery signals. Correlation uses only the designated server-side key lifecycle receipt/version; never record or transmit the key.

## Human ownership and provider checkpoint

Before any hosted change, a controlled operations record must name primary operations/recovery owner, technical lead, privacy owner, and escalation route. The provider owners must attach redacted Vercel and Supabase tier/settings receipts proving least-privilege access, retention capability, and no log drain, replay, raw request, SQL capture, export, or third-party vendor. This runbook does not substitute those receipts.

Use P1 immediately for failed migration apply/verify, failed recovery signal, or three database health failures/5 minutes; P2 next business day for 10 eligible DB failures/10 minutes, 20 auth provider failures/10 minutes, or drill above RTO; P3 daily review for 50 throttles/15 minutes, five migration mismatch/constraint events per deployment, or 5xx >2% with >=20 actions. Verify release/count/synthetic health first and mark `expected_release`, `test`, `duplicate`, `provider_incident`, or `action_required`; change a threshold only after two reviewed windows or provider confirmation.

## Synthetic alert, drill, and rollback

After separate approval, send one non-production synthetic allow-listed event, record only count/time/release/support reference and delivery result, then review false positives. A recovery owner performs approved isolated-target drill only: record change ID and release/ledger hash; inspect backup/PITR metadata without rows; restore to a new isolated target; run schema/ledger/grant and synthetic staff smoke; record RPO source UTC, elapsed time/pass-fail, and cleanup; destroy isolated target under provider process. RPO 24 hours/RTO 8 business hours are planning defaults, not capability claims.

Immediate safe disable: set `OPS_EVENTS_ENABLED=false` and disable alert routing/sampling. It must not disable product audit, auth, access controls, migration checks, backups, or recovery. Re-enable only after synthetic test and owner sign-off. Never restore production over itself, reset Supabase, edit applied migrations, or export rows.

## Evidence and release gating

Use `docs/evidence/wave3-ops-drill-template.md` and `scripts/monitoring-readiness.mjs`. The tool is offline and stdout-only; it rejects paths, output flags, repeated flags, unsafe input, and false GO. It caps stdin at 16,384 UTF-8 bytes and emits one fixed stdout STOP/NO-GO result with nonzero exit for empty, truncated, oversized, malformed, read-error, stale, future, or incoherent evidence. It uses the record's explicit UTC evaluation time: backup point/proof must be <=24 hours old; provider/allow-list and alert/restore-drill proof <=90 days; all real UTC dates must round-trip; and creation through final decision ordering is enforced. Its final GO is bounded schema/freshness/order validation—not provider proof. Pair it with `docs/migration-recovery-runbook.md`: migration ledger/backup/release evidence remains a separate forward-only, offline contract. Stop for missing owner/approval/settings/backup/PITR/isolated-restore/alert/rollback/redaction evidence.
