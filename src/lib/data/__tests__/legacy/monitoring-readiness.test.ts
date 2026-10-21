/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- ported verbatim from plain-node tests (#101); assertions unchanged.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "vitest";
import { validateReadinessEvidence } from "../../../../../scripts/monitoring-readiness.mjs";

const script = new URL("../../../../../scripts/monitoring-readiness.mjs", import.meta.url).pathname;
const stop = { valid: false, status: "STOP", finalDecision: "NO-GO", reason: "invalid-readiness-evidence", offline: true };
const valid = {
  schemaVersion: 2, status: "READY", evidenceCreatedUtc: "2026-03-31T00:00:00Z", evaluatedAtUtc: "2026-03-31T12:00:00Z",
  owners: { operationsOwnerRef: "OPS_PRIMARY", recoveryOwnerRef: "RECOVERY_PRIMARY", technicalLeadRef: "TECH_LEAD", privacyOwnerRef: "PRIVACY_OWNER", escalationPolicyRef: "ESCALATION_V1" },
  retentionAndSampling: { applicationLogsDays: 14, supabaseLogsDays: 7, evidenceDays: 90, expectedAuthSample: "first-per-correlation-name-per-15m", failuresRetained: "all" },
  eventAllowList: { version: "gatsby.ops.v1", reviewReceipt: "EVENT-REVIEW-001", reviewedUtc: "2026-03-31T01:00:00Z" },
  correlationKeyLifecycle: { receipt: "KEY-LIFECYCLE-001", keyVersion: "v1", rotationDueUtc: "2026-12-01T00:00:00Z", overlapDays: 7 },
  providerProof: { vercelReceipt: "VERCEL-SETTINGS-001", vercelProvedUtc: "2026-03-31T02:00:00Z", supabaseReceipt: "SUPABASE-SETTINGS-001", supabaseProvedUtc: "2026-03-31T02:00:00Z" },
  backupAndPitr: { receipt: "BACKUP-001", pointUtc: "2026-03-31T03:00:00Z", provedUtc: "2026-03-31T03:05:00Z" },
  objectives: { rpoHours: 24, rtoBusinessHours: 8 },
  restoreDrill: { receipt: "DRILL-001", startedUtc: "2026-03-31T04:00:00Z", completedUtc: "2026-03-31T05:00:00Z", isolatedTarget: "isolated", elapsedSeconds: 3600, cleanupReceipt: "CLEANUP-001" },
  alerts: { thresholdsVersion: "wave3-defaults-provisional", syntheticResult: "delivered", drillUtc: "2026-03-31T06:00:00Z", falsePositiveReviewReceipt: "FP-REVIEW-001", reviewedUtc: "2026-03-31T07:00:00Z" },
  approval: { receipt: "APPROVAL-001", approvedUtc: "2026-03-31T08:00:00Z" },
  execution: { windowStartUtc: "2026-03-31T09:00:00Z", windowEndUtc: "2026-03-31T12:00:00Z", executedUtc: "2026-03-31T10:00:00Z", smokeUtc: "2026-03-31T10:30:00Z", observationUtc: "2026-03-31T11:00:00Z" },
  rollback: { disableReceipt: "DISABLE-001", reenableTestReceipt: "REENABLE-001" },
  finalDecision: { value: "GO", approverRef: "APPROVER_PRIMARY", decidedUtc: "2026-03-31T11:30:00Z", rationaleReceipt: "GO-REVIEW-001" }
};
function clone() { return structuredClone(valid); }
function run(args, input = "") { return spawnSync(process.execPath, [script, ...args], { input, encoding: "utf8" }); }
function assertCliStop(input) { const result = run(["validate"], input); assert.notEqual(result.status, 0); assert.equal(result.stderr, ""); assert.deepEqual(JSON.parse(result.stdout), stop); }

test("valid coherent redacted record is the only GO with explicit evaluation time", () => {
  assert.deepEqual(validateReadinessEvidence(valid), { valid: true, status: "READY", finalDecision: "GO", reason: "complete-record", offline: true });
  const result = run(["validate"], JSON.stringify(valid));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).finalDecision, "GO");
  assert.doesNotMatch(result.stdout, /VERCEL-|SUPABASE-|BACKUP-/);
});

test("oversized stdin and every incomplete read path return one fixed STOP response", () => {
  assertCliStop(JSON.stringify({ x: "A".repeat(17000) }));
  for (const input of ["", "{", "null", "[]", JSON.stringify({ schemaVersion: 2 })]) assertCliStop(input);
});

test("strict UTC calendar parsing rejects impossible, offset, local, future, and stale evidence", () => {
  for (const mutate of [
    (r) => { r.backupAndPitr.pointUtc = "2026-02-30T00:00:00Z"; },
    (r) => { r.backupAndPitr.pointUtc = "2026-03-31T03:00:00+00:00"; },
    (r) => { r.backupAndPitr.pointUtc = "2026-03-31T03:00:00"; },
    (r) => { r.providerProof.vercelProvedUtc = "2026-04-02T00:00:00Z"; },
    (r) => { r.backupAndPitr.pointUtc = "2026-03-30T11:59:00Z"; },
    (r) => { r.restoreDrill.completedUtc = "2025-12-31T00:00:00Z"; },
  ]) { const record = clone(); mutate(record); assert.deepEqual(validateReadinessEvidence(record), stop); }
});

test("freshness boundaries and duration/order regressions fail closed", () => {
  const boundary = clone(); boundary.evidenceCreatedUtc = "2026-03-30T00:00:00Z"; boundary.backupAndPitr.pointUtc = "2026-03-30T12:00:00Z"; boundary.backupAndPitr.provedUtc = "2026-03-30T12:00:00Z"; assert.equal(validateReadinessEvidence(boundary).finalDecision, "GO");
  for (const mutate of [
    (r) => { r.backupAndPitr.pointUtc = "2026-03-31T03:06:00Z"; },
    (r) => { r.restoreDrill.elapsedSeconds = 3599; },
    (r) => { r.finalDecision.decidedUtc = "2026-03-31T04:30:00Z"; },
    (r) => { r.execution.windowEndUtc = "2026-03-31T18:00:00Z"; },
    (r) => { r.alerts.reviewedUtc = "2026-03-31T05:00:00Z"; },
  ]) { const record = clone(); mutate(record); assert.deepEqual(validateReadinessEvidence(record), stop); }
});

test("unsafe PII, flags, and unknown structure stay offline and do not echo input", () => {
  const hostile = "student@example.test"; const record = clone(); record.backupAndPitr.receipt = hostile;
  const result = run(["validate"], JSON.stringify(record)); assert.notEqual(result.status, 0); assert.equal(`${result.stdout}${result.stderr}`.includes(hostile), false);
  const extra = clone(); extra.unreviewedDetail = { token: "secret" }; assert.deepEqual(validateReadinessEvidence(extra), stop);
  for (const args of [["template", "--output", "/tmp/evidence"], ["validate", "--record", "x"], ["validate", "validate"]]) { const bad = run(args, JSON.stringify(valid)); assert.notEqual(bad.status, 0); assert.equal(bad.stdout, ""); assert.doesNotMatch(bad.stderr, /tmp|evidence|record/); }
});
