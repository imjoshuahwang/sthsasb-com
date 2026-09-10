#!/usr/bin/env node
import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS_DIRECTORY = resolve(REPOSITORY_ROOT, "supabase/migrations");
const VERSION = /^(?!0000)\d{4}$/;
const TARGET = /^[a-z][a-z0-9-]{0,31}$/;
const FILENAME = /^((?!0000)\d{4})_[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.sql$/;

function fail(code) { throw new Error(code); }
function sha256(value) { return createHash("sha256").update(value).digest("hex"); }
function sameFile(left, right) { return left.dev === right.dev && left.ino === right.ino && left.size === right.size && left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs; }
function contained(path, root) { const pathRelative = relative(root, path); return pathRelative !== "" && !pathRelative.startsWith("..") && !pathRelative.includes("../"); }

function canonicalMigrationsDirectory() {
  let rootStat;
  let migrationStat;
  let realRoot;
  let realMigrations;
  try {
    rootStat = lstatSync(REPOSITORY_ROOT);
    migrationStat = lstatSync(MIGRATIONS_DIRECTORY);
    realRoot = realpathSync(REPOSITORY_ROOT);
    realMigrations = realpathSync(MIGRATIONS_DIRECTORY);
  } catch { fail("invalid-migration-root"); }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || !migrationStat.isDirectory() || migrationStat.isSymbolicLink() || realMigrations !== resolve(realRoot, "supabase/migrations")) fail("invalid-migration-root");
  return realMigrations;
}

function hashRegularMigration(file, realMigrations) {
  const candidate = resolve(MIGRATIONS_DIRECTORY, file);
  let before;
  let realCandidate;
  let descriptor;
  try {
    before = lstatSync(candidate);
    if (before.isSymbolicLink() || !before.isFile()) fail("invalid-migration-entry");
    realCandidate = realpathSync(candidate);
    if (!contained(realCandidate, realMigrations) || dirname(realCandidate) !== realMigrations) fail("invalid-migration-entry");
    descriptor = openSync(candidate, constants.O_RDONLY | constants.O_NOFOLLOW);
    const opened = fstatSync(descriptor);
    if (!opened.isFile() || !sameFile(before, opened)) fail("invalid-migration-entry");
    const content = readFileSync(descriptor);
    const after = fstatSync(descriptor);
    const finalPath = lstatSync(candidate);
    if (finalPath.isSymbolicLink() || !finalPath.isFile() || !sameFile(before, after) || !sameFile(before, finalPath)) fail("migration-changed-during-read");
    return sha256(content);
  } catch (error) {
    if (error.message === "invalid-migration-entry" || error.message === "migration-changed-during-read") throw error;
    fail("invalid-migration-entry");
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

export function migrationInventory(directory = MIGRATIONS_DIRECTORY) {
  if (resolve(directory) !== MIGRATIONS_DIRECTORY) fail("noncanonical-migration-root");
  const realMigrations = canonicalMigrationsDirectory();
  let entries;
  try { entries = readdirSync(MIGRATIONS_DIRECTORY); } catch { fail("invalid-migration-root"); }
  const inventory = entries.map((file) => {
    const match = FILENAME.exec(file);
    if (!match) fail("invalid-migration-inventory");
    return { version: match[1], sha256: hashRegularMigration(file, realMigrations) };
  }).sort((left, right) => left.version.localeCompare(right.version));
  if (!inventory.length || new Set(inventory.map(({ version }) => version)).size !== inventory.length) fail("invalid-migration-inventory");
  return inventory;
}

export function validateLedger(inventory, ledger) {
  const expected = inventory.map(({ version }) => version);
  if (!Array.isArray(ledger) || !ledger.every((version) => typeof version === "string" && VERSION.test(version))) return { ok: false, reason: "invalid-ledger", expected, actual: [] };
  const actual = [...ledger];
  if (new Set(actual).size !== actual.length) return { ok: false, reason: "duplicate-ledger-version", expected, actual };
  if (actual.join(",") !== expected.join(",")) return { ok: false, reason: "ledger-mismatch", expected, actual };
  return { ok: true, reason: null, expected, actual };
}

function unknown() { return "unknown"; }
export function evidenceTemplate(stage, target, inventory, ledgerCheck) {
  return { schemaVersion: 1, stage, target: target === "local" ? "local" : "hosted-label-confirmed", dryRun: true, migrationInventory: inventory,
    ledger: { status: ledgerCheck.ok ? "match" : "STOP", reason: ledgerCheck.reason, versions: ledgerCheck.actual },
    release: { status: "STOP", identities: { pr: unknown(), baseCommit: unknown(), headCommit: unknown(), migrationHashes: inventory.map(({ version, sha256 }) => ({ version, sha256 })) }, backupOrPitr: { receipt: unknown(), timestampUtc: unknown(), recoveryOwner: unknown() }, owners: { releaseOperator: unknown(), databaseReviewer: unknown(), applicationOwner: unknown(), recoveryOwner: unknown(), approver: unknown() }, windowUtc: { start: unknown(), end: unknown() }, compensation: { identity: unknown(), sha256: unknown() }, providerMechanism: { identity: unknown(), receipt: unknown() }, preflight: { outcome: ledgerCheck.ok ? "unknown" : "STOP" }, postflight: { outcome: "unknown" }, syntheticSmoke: { outcome: "unknown" }, observation: { outcome: "unknown" }, stopReasons: ledgerCheck.ok ? ["incomplete-required-evidence"] : [ledgerCheck.reason], finalDecision: { value: "NO-GO", reason: "incomplete-required-evidence" } }, hostedAction: "never-connects-or-applies" };
}

function parseArgs(args) {
  const command = args[0] ?? "preflight";
  if (!["preflight", "postflight", "check"].includes(command)) fail("invalid-command");
  const options = new Map();
  for (let index = 1; index < args.length; index += 2) {
    const flag = args[index]; const value = args[index + 1];
    if (!/^--(?:target|confirm|ledger|dry-run)$/.test(flag ?? "") || value === undefined || value === "" || options.has(flag)) fail("invalid-options");
    options.set(flag, value);
  }
  if (options.has("--dry-run") && options.get("--dry-run") !== "true") fail("invalid-dry-run");
  if (!options.has("--ledger")) fail("missing-ledger");
  return { command, target: options.get("--target") ?? "local", confirm: options.get("--confirm"), ledger: options.get("--ledger") };
}
function targetFrom(options) {
  if (options.target === "local") { if (options.confirm) fail("invalid-confirmation"); return "local"; }
  const name = /^hosted:([a-z][a-z0-9-]{0,31})$/.exec(options.target)?.[1];
  if (!name || options.confirm !== options.target || !TARGET.test(name)) fail("invalid-hosted-target");
  return name;
}
function readLedger(path) { try { const parsed = JSON.parse(readFileSync(path, "utf8")); if (!Array.isArray(parsed) || !parsed.every((version) => typeof version === "string" && VERSION.test(version))) fail("invalid-ledger"); return parsed; } catch { fail("invalid-ledger"); } }
function main() {
  const options = parseArgs(process.argv.slice(2)); const inventory = migrationInventory(); const ledgerCheck = validateLedger(inventory, readLedger(options.ledger)); const target = targetFrom(options);
  const result = options.command === "check" ? { target: target === "local" ? "local" : "hosted-label-confirmed", dryRun: true, ...ledgerCheck } : evidenceTemplate(options.command, target, inventory, ledgerCheck);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`); if (!ledgerCheck.ok) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { try { main(); } catch (error) { process.stderr.write(`migration-recovery: ${error.message}\n`); process.exitCode = 1; } }
