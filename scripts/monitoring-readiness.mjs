#!/usr/bin/env node
/** Offline-only Wave 3 readiness template and deterministic fail-closed validator. */
const SAFE_REF = /^[A-Z][A-Z0-9_-]{2,63}$/;
const RECEIPT = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const EVENT_ALLOW_LIST = "gatsby.ops.v1";
const MAX_STDIN_BYTES = 16384;
const DAY = 86400000;
const STOP = { valid: false, status: "STOP", finalDecision: "NO-GO", reason: "invalid-readiness-evidence", offline: true };

function unknown() { return "unknown"; }
function template() {
  return {
    schemaVersion: 2, status: "STOP", evaluatedAtUtc: unknown(), evidenceCreatedUtc: unknown(),
    owners: { operationsOwnerRef: unknown(), recoveryOwnerRef: unknown(), technicalLeadRef: unknown(), privacyOwnerRef: unknown(), escalationPolicyRef: unknown() },
    retentionAndSampling: { applicationLogsDays: unknown(), supabaseLogsDays: unknown(), evidenceDays: unknown(), expectedAuthSample: unknown(), failuresRetained: unknown() },
    eventAllowList: { version: EVENT_ALLOW_LIST, reviewReceipt: unknown(), reviewedUtc: unknown() },
    correlationKeyLifecycle: { receipt: unknown(), keyVersion: "v1", rotationDueUtc: unknown(), overlapDays: unknown() },
    providerProof: { vercelReceipt: unknown(), vercelProvedUtc: unknown(), supabaseReceipt: unknown(), supabaseProvedUtc: unknown() },
    backupAndPitr: { receipt: unknown(), pointUtc: unknown(), provedUtc: unknown() },
    objectives: { rpoHours: 24, rtoBusinessHours: 8 },
    restoreDrill: { receipt: unknown(), startedUtc: unknown(), completedUtc: unknown(), isolatedTarget: "unknown", elapsedSeconds: unknown(), cleanupReceipt: unknown() },
    alerts: { thresholdsVersion: "wave3-defaults-provisional", syntheticResult: "unknown", drillUtc: unknown(), falsePositiveReviewReceipt: unknown(), reviewedUtc: unknown() },
    approval: { receipt: unknown(), approvedUtc: unknown() },
    execution: { windowStartUtc: unknown(), windowEndUtc: unknown(), executedUtc: unknown(), smokeUtc: unknown(), observationUtc: unknown() },
    rollback: { disableReceipt: unknown(), reenableTestReceipt: unknown() },
    finalDecision: { value: "NO-GO", approverRef: unknown(), decidedUtc: unknown(), rationaleReceipt: unknown() }
  };
}

function plain(value) { return Boolean(value) && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype; }
function exact(value, keys) { return plain(value) && Object.keys(value).sort().join(",") === [...keys].sort().join(","); }
function safeString(value) { return typeof value === "string" && value.length <= 128 && !/[\x00-\x1f\x7f]/.test(value) && !/@|:\/\/|bearer|token|secret|password|cookie|authorization|jwt/i.test(value); }
function ref(value) { return typeof value === "string" && SAFE_REF.test(value); }
function receipt(value) { return typeof value === "string" && value !== "unknown" && RECEIPT.test(value) && safeString(value); }
function utcMs(value) {
  if (typeof value !== "string" || !ISO_UTC.test(value)) return undefined;
  const time = Date.parse(value);
  if (!Number.isSafeInteger(time)) return undefined;
  const canonical = new Date(time).toISOString();
  return value === canonical || (value === canonical.replace(".000Z", "Z")) ? time : undefined;
}
function days(value, max) { return Number.isInteger(value) && value >= 0 && value <= max; }
function fresh(time, evaluation, maximumAge) { return time <= evaluation && evaluation - time <= maximumAge; }
function ordered(...times) { return times.every((time, index) => index === 0 || times[index - 1] <= time); }

export function validateReadinessEvidence(record) {
  try {
    if (!exact(record, ["schemaVersion", "status", "evaluatedAtUtc", "evidenceCreatedUtc", "owners", "retentionAndSampling", "eventAllowList", "correlationKeyLifecycle", "providerProof", "backupAndPitr", "objectives", "restoreDrill", "alerts", "approval", "execution", "rollback", "finalDecision"]) || record.schemaVersion !== 2 || (record.status !== "STOP" && record.status !== "READY")) return STOP;
    const { owners, retentionAndSampling: retention, eventAllowList: events, correlationKeyLifecycle: correlation, providerProof: provider, backupAndPitr: backup, objectives, restoreDrill: drill, alerts, approval, execution, rollback, finalDecision: decision } = record;
    const evaluation = utcMs(record.evaluatedAtUtc); const created = utcMs(record.evidenceCreatedUtc);
    if (evaluation === undefined || created === undefined || !fresh(created, evaluation, 90 * DAY)) return STOP;
    if (!exact(owners, ["operationsOwnerRef", "recoveryOwnerRef", "technicalLeadRef", "privacyOwnerRef", "escalationPolicyRef"]) || !Object.values(owners).every(ref)) return STOP;
    if (!exact(retention, ["applicationLogsDays", "supabaseLogsDays", "evidenceDays", "expectedAuthSample", "failuresRetained"]) || !days(retention.applicationLogsDays, 14) || !days(retention.supabaseLogsDays, 7) || !days(retention.evidenceDays, 90) || retention.expectedAuthSample !== "first-per-correlation-name-per-15m" || retention.failuresRetained !== "all") return STOP;
    const allowListReview = utcMs(events?.reviewedUtc); const rotationDue = utcMs(correlation?.rotationDueUtc); const vercelProof = utcMs(provider?.vercelProvedUtc); const supabaseProof = utcMs(provider?.supabaseProvedUtc); const backupPoint = utcMs(backup?.pointUtc); const backupProof = utcMs(backup?.provedUtc); const drillStart = utcMs(drill?.startedUtc); const drillComplete = utcMs(drill?.completedUtc); const alertDrill = utcMs(alerts?.drillUtc); const alertReview = utcMs(alerts?.reviewedUtc); const approvalTime = utcMs(approval?.approvedUtc); const windowStart = utcMs(execution?.windowStartUtc); const windowEnd = utcMs(execution?.windowEndUtc); const executed = utcMs(execution?.executedUtc); const smoke = utcMs(execution?.smokeUtc); const observation = utcMs(execution?.observationUtc); const decisionTime = utcMs(decision?.decidedUtc);
    if (!exact(events, ["version", "reviewReceipt", "reviewedUtc"]) || events.version !== EVENT_ALLOW_LIST || !receipt(events.reviewReceipt) || allowListReview === undefined || !fresh(allowListReview, evaluation, 90 * DAY)) return STOP;
    if (!exact(correlation, ["receipt", "keyVersion", "rotationDueUtc", "overlapDays"]) || !receipt(correlation.receipt) || correlation.keyVersion !== "v1" || rotationDue === undefined || rotationDue <= evaluation || rotationDue > evaluation + 366 * DAY || correlation.overlapDays !== 7) return STOP;
    if (!exact(provider, ["vercelReceipt", "vercelProvedUtc", "supabaseReceipt", "supabaseProvedUtc"]) || !receipt(provider.vercelReceipt) || !receipt(provider.supabaseReceipt) || vercelProof === undefined || supabaseProof === undefined || !fresh(vercelProof, evaluation, 90 * DAY) || !fresh(supabaseProof, evaluation, 90 * DAY)) return STOP;
    if (!exact(backup, ["receipt", "pointUtc", "provedUtc"]) || !receipt(backup.receipt) || backupPoint === undefined || backupProof === undefined || !fresh(backupPoint, evaluation, 24 * 60 * 60 * 1000) || !fresh(backupProof, evaluation, 24 * 60 * 60 * 1000) || backupPoint > backupProof) return STOP;
    if (!exact(objectives, ["rpoHours", "rtoBusinessHours"]) || objectives.rpoHours !== 24 || objectives.rtoBusinessHours !== 8) return STOP;
    if (!exact(drill, ["receipt", "startedUtc", "completedUtc", "isolatedTarget", "elapsedSeconds", "cleanupReceipt"]) || !receipt(drill.receipt) || drillStart === undefined || drillComplete === undefined || drill.isolatedTarget !== "isolated" || !Number.isInteger(drill.elapsedSeconds) || drill.elapsedSeconds < 0 || drill.elapsedSeconds > 28800 || drillComplete - drillStart !== drill.elapsedSeconds * 1000 || !receipt(drill.cleanupReceipt) || !fresh(drillComplete, evaluation, 90 * DAY)) return STOP;
    if (!exact(alerts, ["thresholdsVersion", "syntheticResult", "drillUtc", "falsePositiveReviewReceipt", "reviewedUtc"]) || alerts.thresholdsVersion !== "wave3-defaults-provisional" || alerts.syntheticResult !== "delivered" || alertDrill === undefined || alertReview === undefined || !receipt(alerts.falsePositiveReviewReceipt) || !fresh(alertDrill, evaluation, 90 * DAY) || !fresh(alertReview, evaluation, 90 * DAY) || alertDrill > alertReview) return STOP;
    if (!exact(approval, ["receipt", "approvedUtc"]) || !receipt(approval.receipt) || approvalTime === undefined) return STOP;
    if (!exact(execution, ["windowStartUtc", "windowEndUtc", "executedUtc", "smokeUtc", "observationUtc"]) || [windowStart, windowEnd, executed, smoke, observation].some((time) => time === undefined) || windowEnd - windowStart > 8 * 60 * 60 * 1000) return STOP;
    if (!exact(rollback, ["disableReceipt", "reenableTestReceipt"]) || !receipt(rollback.disableReceipt) || !receipt(rollback.reenableTestReceipt)) return STOP;
    if (!exact(decision, ["value", "approverRef", "decidedUtc", "rationaleReceipt"]) || !["GO", "NO-GO"].includes(decision.value) || !ref(decision.approverRef) || decisionTime === undefined || !receipt(decision.rationaleReceipt)) return STOP;
    if (!ordered(created, backupPoint, backupProof, drillStart, drillComplete, approvalTime, windowStart, executed, smoke, observation, decisionTime, evaluation) || !ordered(created, allowListReview, approvalTime) || !ordered(created, vercelProof, approvalTime) || !ordered(created, supabaseProof, approvalTime) || !ordered(created, alertDrill, alertReview, approvalTime) || executed > windowEnd || decisionTime > evaluation) return STOP;
    if (decision.value !== "GO" || record.status !== "READY") return { valid: true, status: "STOP", finalDecision: "NO-GO", reason: "not-approved", offline: true };
    return { valid: true, status: "READY", finalDecision: "GO", reason: "complete-record", offline: true };
  } catch { return STOP; }
}

function writeResult(result) { process.stdout.write(`${JSON.stringify(result)}\n`); process.exitCode = result.valid && result.finalDecision === "GO" ? 0 : 1; }
function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !["template", "validate"].includes(args[0])) { process.stderr.write("monitoring-readiness: invalid-command\n"); process.exitCode = 1; return; }
  if (args[0] === "template") { process.stdout.write(`${JSON.stringify(template(), null, 2)}\n`); return; }
  let input = ""; let bytes = 0; let finished = false;
  const finish = (result) => { if (!finished) { finished = true; writeResult(result); } };
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => { if (finished) return; bytes += Buffer.byteLength(chunk); if (bytes > MAX_STDIN_BYTES) { process.stdin.pause(); finish(STOP); return; } input += chunk; });
  process.stdin.on("error", () => finish(STOP));
  process.stdin.on("end", () => { if (finished) return; try { finish(validateReadinessEvidence(JSON.parse(input))); } catch { finish(STOP); } });
  process.stdin.on("close", () => finish(STOP));
}
if (process.argv[1] && new URL(`file://${process.argv[1]}`).pathname === new URL(import.meta.url).pathname) main();
