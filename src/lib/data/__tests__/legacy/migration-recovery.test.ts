/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- ported verbatim from plain-node tests (#101); assertions unchanged.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { migrationInventory, validateLedger } from "../../../../../scripts/migration-recovery.mjs";

const script = new URL("../../../../../scripts/migration-recovery.mjs", import.meta.url).pathname;
const migrationsDirectory = new URL("../../../../../supabase/migrations/", import.meta.url).pathname.slice(0, -1);
const fixture = mkdtempSync(join(tmpdir(), "migration-recovery-"));
const ledger = join(fixture, "ledger.json");
writeFileSync(ledger, JSON.stringify(migrationInventory().map(({ version }) => version)));

function run(...args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
}

function rejected(...args) {
  const result = run(...args);
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, "");
  return result;
}

test("ledger validation requires exact ordered, unique canonical versions", () => {
  const inventory = [{ version: "0001" }, { version: "0002" }];
  assert.equal(validateLedger(inventory, ["0001", "0002"]).ok, true);
  for (const invalid of [["0002", "0001"], ["0001", "0001"], ["1", "0002"], ["0000000000001"], ["0001", "x;token=secret"]]) {
    assert.equal(validateLedger(inventory, invalid).ok, false);
  }
});

test("preflight is always local dry-run and does not disclose migration filenames", () => {
  const result = run("preflight", "--ledger", ledger);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.target, "local");
  assert.equal(report.dryRun, true);
  assert.ok(report.migrationInventory.every(({ version, sha256 }) => /^\d{4}$/.test(version) && /^[a-f0-9]{64}$/.test(sha256)));
  assert.doesNotMatch(result.stdout, /\.sql|secret|token|@/i);
});

test("incomplete evidence defaults to structured STOP and NO-GO", () => {
  const result = run("postflight", "--ledger", ledger);
  assert.equal(result.status, 0, result.stderr);
  const release = JSON.parse(result.stdout).release;
  assert.equal(release.status, "STOP");
  assert.equal(release.finalDecision.value, "NO-GO");
  assert.equal(release.identities.pr, "unknown");
  assert.equal(release.backupOrPitr.receipt, "unknown");
  assert.equal(release.windowUtc.start, "unknown");
  assert.equal(release.compensation.sha256, "unknown");
  assert.equal(release.providerMechanism.receipt, "unknown");
  assert.equal(release.syntheticSmoke.outcome, "unknown");
  assert.equal(release.observation.outcome, "unknown");
});

test("hosted labels require one matching safe confirmation and remain dry-run", () => {
  const result = run("check", "--ledger", ledger, "--target", "hosted:release", "--confirm", "hosted:release", "--dry-run", "true");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).dryRun, true);
  for (const args of [
    ["--target", "hosted:release"],
    ["--target", "hosted:release", "--confirm", "hosted:other"],
    ["--target", "hosted:release;token=secret", "--confirm", "hosted:release;token=secret"],
    ["--target", "hosted:release", "--target", "local", "--confirm", "hosted:release"],
    ["--target", "hosted:release", "--confirm", "hosted:other", "--confirm", "hosted:release"],
    ["--dry-run", "false"], ["--dry-run", "yes"],
  ]) {
    const rejectedResult = rejected("check", "--ledger", ledger, ...args);
    assert.doesNotMatch(rejectedResult.stderr, /secret|release;|other/);
  }
}, 30_000); // spawns node eight times; the 5s default flakes on a loaded machine

test("unknown, empty, malformed, and output-writing flags fail closed", () => {
  for (const args of [
    ["--migrations", fixture], ["--output", join(fixture, "evidence.json")], ["--unknown", "x"], ["--ledger", ""], ["--confirm", "hosted:release"],
  ]) rejected("check", "--ledger", ledger, ...args);
});

test("noncanonical inventory roots and unsafe migration names cannot enter output", () => {
  const outside = mkdtempSync(join(tmpdir(), "migration-secret-token-"));
  writeFileSync(join(outside, "9999_token-secret.sql"), "select 1");
  assert.throws(() => migrationInventory(outside), /noncanonical-migration-root/);
  const result = rejected("preflight", "--ledger", ledger, "--migrations", outside);
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, /secret|token|9999/);
});

test("bad ledger files and unsafe ledger values stop without echoing contents", () => {
  const bad = join(fixture, "bad-ledger.json");
  writeFileSync(bad, '["0001", "token=supersecret@example.test"]');
  const result = rejected("check", "--ledger", bad);
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, /supersecret|@|token/);
});

test("symlinked migration files and directories are rejected without leaking paths", () => {
  const external = mkdtempSync(join(tmpdir(), "external-secret-token-"));
  const externalFile = join(external, "outside.sql");
  const externalDirectory = join(external, "directory");
  writeFileSync(externalFile, "outside");
  mkdirSync(externalDirectory);
  for (const [name, target] of [["9998_external.sql", externalFile], ["9999_directory.sql", externalDirectory]]) {
    const link = join(migrationsDirectory, name);
    symlinkSync(target, link);
    try {
      assert.throws(() => migrationInventory(), /invalid-migration-entry/);
      const result = rejected("check", "--ledger", ledger);
      assert.doesNotMatch(`${result.stdout}${result.stderr}`, /external|secret|token|999[89]/);
    } finally {
      unlinkSync(link);
    }
  }
  assert.equal(lstatSync(migrationsDirectory).isSymbolicLink(), false);
  assert.doesNotThrow(() => migrationInventory());
});

test("a replaced canonical migration directory is rejected and restored", () => {
  const backup = `${migrationsDirectory}-symlink-test-${process.pid}`;
  renameSync(migrationsDirectory, backup);
  symlinkSync(backup, migrationsDirectory, "dir");
  try {
    assert.throws(() => migrationInventory(), /invalid-migration-root/);
  } finally {
    unlinkSync(migrationsDirectory);
    renameSync(backup, migrationsDirectory);
  }
  assert.equal(lstatSync(migrationsDirectory).isSymbolicLink(), false);
  assert.doesNotThrow(() => migrationInventory());
});
