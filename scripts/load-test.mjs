#!/usr/bin/env node
// Concurrent-signup load harness for the ASB board.
//
// Dependency-free on purpose: Node built-ins only (node:process, node:crypto,
// global fetch). It is a script you point at a THROWAWAY environment; it is
// not a test-runner plugin and it installs nothing.
//
// What it does, in order:
//   1. Refuses to run unless the target is provably non-production AND the
//      operator typed that target's host into LOAD_TEST_CONFIRM. Every guard
//      runs BEFORE the first byte of write traffic.
//   2. Creates ONE disposable open occurrence with capacity 100.
//   3. Fires N (default 200) concurrent signups from N unique students.
//   4. Asserts: every request answered, exactly `capacity` confirmed and the
//      rest waitlisted, zero duplicate active signups, zero 5xx.
//   5. Samples the cached public reads and reports p50/p95/p99 for both phases.
//   6. Deletes ONLY the fixture it created, and only after re-reading that
//      exact id back off the API and matching its title. If it cannot confirm
//      the id it leaves the row alone and says so. There is no delete-by-name,
//      no delete-by-prefix, and no loop over more than one id anywhere.
//
// Usage:
//   LOAD_TEST_TARGET=http://localhost:3000 \
//   LOAD_TEST_CONFIRM=localhost \
//   GATSBY_SHARED_SECRET=... \
//   node scripts/load-test.mjs
//
// Flags: --target=URL --confirm=HOST --secret=TOKEN --concurrency=200
//        --capacity=100 --reads=30 --dry-run
//
// --dry-run runs every guard and prints the plan, then exits 0 WITHOUT sending
// a single request. It is the safe way to prove the guards are wired up.

import process from "node:process";
import { randomUUID } from "node:crypto";

// ---------------------------------------------------------------- exit codes
const EXIT_OK = 0;
const EXIT_REFUSED = 2;   // a safety guard said no
const EXIT_FAILED = 1;    // it ran, and an assertion failed

// --------------------------------------------------------------------- argv
function parseArgs(argv) {
  const out = {};
  for (const arg of argv) {
    if (!arg.startsWith("--")) continue;
    const [key, ...rest] = arg.slice(2).split("=");
    out[key] = rest.length ? rest.join("=") : "true";
  }
  return out;
}
const args = parseArgs(process.argv.slice(2));
const env = process.env;

const rawTarget = args.target ?? env.LOAD_TEST_TARGET ?? "";
const rawConfirm = args.confirm ?? env.LOAD_TEST_CONFIRM ?? "";
const secret = args.secret ?? env.GATSBY_SHARED_SECRET ?? "";
const dryRun = args["dry-run"] === "true";
const concurrency = Number(args.concurrency ?? env.LOAD_TEST_CONCURRENCY ?? 200);
const capacity = Number(args.capacity ?? env.LOAD_TEST_CAPACITY ?? 100);
const readSamples = Number(args.reads ?? env.LOAD_TEST_READS ?? 30);

// Acceptance thresholds, in milliseconds.
const READ_P95_MS = 1000;
const WRITE_P95_MS = 5000;

function refuse(...lines) {
  console.error("\nREFUSING TO RUN");
  console.error("---------------");
  for (const line of lines) console.error(line);
  console.error("");
  process.exit(EXIT_REFUSED);
}

// ------------------------------------------------------------ safety guards
// Deny by default. A host is production unless it is on the non-production
// allowlist below, so a brand new URL nobody has thought about is treated as
// production and rejected, not waved through.
const KNOWN_PRODUCTION_HOSTS = new Set([
  "sthsasb.com",
  "www.sthsasb.com",
]);

function isNonProductionHost(host) {
  if (KNOWN_PRODUCTION_HOSTS.has(host)) return false;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") return true;
  if (host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host.startsWith("staging.") || host.startsWith("preview.") || host.startsWith("dev.")) return true;
  if (host.startsWith("127.0.0.")) return true;
  return false; // unrecognised == production
}

function guard() {
  if (!rawTarget) {
    refuse(
      "No target. Set LOAD_TEST_TARGET (or --target=URL) to the base URL of a",
      "throwaway environment. This harness has no default target on purpose:",
      "a default is how you load-test production by accident.",
    );
  }

  let url;
  try {
    url = new URL(rawTarget);
  } catch {
    refuse(`LOAD_TEST_TARGET is not a URL: ${JSON.stringify(rawTarget)}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    refuse(`LOAD_TEST_TARGET must be http(s), got ${url.protocol}`);
  }

  const host = url.hostname.toLowerCase();
  if (!isNonProductionHost(host)) {
    refuse(
      `Host ${JSON.stringify(host)} is treated as PRODUCTION.`,
      "",
      "This harness creates real rows and fires hundreds of real signups. It",
      "will only talk to a host it recognises as non-production:",
      "  localhost / 127.0.0.x / ::1 / *.localhost / *.local",
      "  staging.* / preview.* / dev.*",
      "Everything else — including sthsasb.com and any host not on that list —",
      "is production as far as this script is concerned.",
      "",
      "If you have a new staging host, add it to KNOWN non-production matching",
      "in scripts/load-test.mjs deliberately, in a commit someone reviews.",
    );
  }

  // The opt-in is a second, independent factor: the operator has to name the
  // host they are about to hammer. Copy-pasting the command is not enough.
  if (!rawConfirm) {
    refuse(
      `Target ${url.origin} passed the non-production check, but there is no opt-in.`,
      `Set LOAD_TEST_CONFIRM=${host} (exactly that host) to confirm you mean it.`,
    );
  }
  if (rawConfirm.trim().toLowerCase() !== host) {
    refuse(
      "Opt-in does not match the target.",
      `  LOAD_TEST_CONFIRM = ${JSON.stringify(rawConfirm)}`,
      `  target host       = ${JSON.stringify(host)}`,
      "These must be identical. A mismatch usually means the target changed and",
      "the opt-in did not.",
    );
  }

  if (!secret) {
    refuse(
      "GATSBY_SHARED_SECRET is not set. Every /api/gatsby route needs it, and",
      "without it the run would just collect 401s and call them failures.",
    );
  }

  if (!Number.isInteger(concurrency) || concurrency < 1) refuse(`--concurrency must be a positive integer (got ${concurrency})`);
  if (!Number.isInteger(capacity) || capacity < 1) refuse(`--capacity must be a positive integer (got ${capacity})`);
  if (concurrency <= capacity) {
    refuse(
      `--concurrency (${concurrency}) must exceed --capacity (${capacity}), otherwise`,
      "nothing is waitlisted and the test proves nothing about the boundary.",
    );
  }

  return { origin: url.origin, host };
}

// ------------------------------------------------------------------ helpers
function percentile(sortedMs, p) {
  if (sortedMs.length === 0) return null;
  const rank = Math.ceil((p / 100) * sortedMs.length);
  return sortedMs[Math.min(sortedMs.length - 1, Math.max(0, rank - 1))];
}

function summarise(label, durations) {
  const sorted = [...durations].sort((a, b) => a - b);
  return {
    label,
    n: sorted.length,
    min: sorted[0] ?? null,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted[sorted.length - 1] ?? null,
  };
}

function printStats(s) {
  const fmt = (v) => (v === null ? "n/a" : `${Math.round(v)}ms`);
  console.log(
    `  ${s.label.padEnd(22)} n=${String(s.n).padStart(4)}  ` +
    `min=${fmt(s.min)}  p50=${fmt(s.p50)}  p95=${fmt(s.p95)}  p99=${fmt(s.p99)}  max=${fmt(s.max)}`,
  );
}

async function call(origin, path, { method = "GET", body, auth = true } = {}) {
  const started = performance.now();
  const headers = {};
  if (auth) headers.authorization = `Bearer ${secret}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  try {
    const res = await fetch(`${origin}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* HTML page or empty body */ }
    return { ok: res.ok, status: res.status, json, text, ms: performance.now() - started };
  } catch (error) {
    return { ok: false, status: 0, json: null, text: String(error), ms: performance.now() - started, networkError: true };
  }
}

// --------------------------------------------------------------------- main
async function main() {
  const { origin, host } = guard();

  const runId = `lt-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
  const fixtureTitle = `LOAD TEST FIXTURE ${runId}`;
  const starts = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const ends = new Date(starts.getTime() + 2 * 3600 * 1000);

  console.log("ASB concurrent-signup load harness");
  console.log("==================================");
  console.log(`  target        ${origin}  (host ${host}, confirmed by LOAD_TEST_CONFIRM)`);
  console.log(`  fixture       "${fixtureTitle}"`);
  console.log(`  capacity      ${capacity}`);
  console.log(`  signups       ${concurrency} concurrent, ${concurrency} unique students`);
  console.log(`  expectation   ${capacity} confirmed / ${concurrency - capacity} waitlisted`);
  console.log(`  read samples  ${readSamples} against / and /leaderboard`);
  console.log(`  acceptance    cached read p95 < ${READ_P95_MS}ms, signup p95 < ${WRITE_P95_MS}ms`);

  if (dryRun) {
    console.log("\nDRY RUN — every guard above passed. No request was sent, no row created.");
    process.exit(EXIT_OK);
  }

  const failures = [];

  // 1. one disposable occurrence -------------------------------------------
  console.log("\n[1/5] creating the fixture occurrence");
  const created = await call(origin, "/api/gatsby/manage/create-event", {
    method: "POST",
    body: {
      title: fixtureTitle,
      description: `Disposable load-test fixture ${runId}. Safe to delete.`,
      location: "LOAD TEST — not a real room",
      startsAt: starts.toISOString(),
      endsAt: ends.toISOString(),
      capacity,
      hoursValue: 0,
      status: "open",
    },
  });
  if (!created.ok) {
    console.error(`  create failed: HTTP ${created.status} ${created.text.slice(0, 300)}`);
    process.exit(EXIT_FAILED);
  }
  const fixtureId = created.json?.event?.id ?? null;
  const createdTitle = created.json?.event?.title ?? null;
  if (typeof fixtureId !== "string" || !fixtureId || createdTitle !== fixtureTitle) {
    console.error("  create returned something this script cannot identify as its own fixture:");
    console.error(`    id=${JSON.stringify(fixtureId)} title=${JSON.stringify(createdTitle)}`);
    console.error("  Aborting BEFORE any signups, and deleting nothing.");
    process.exit(EXIT_FAILED);
  }
  console.log(`  id ${fixtureId}`);

  // 2. concurrent signups ---------------------------------------------------
  console.log(`\n[2/5] firing ${concurrency} concurrent signups`);
  const students = Array.from({ length: concurrency }, (_, i) => ({
    studentEmail: `loadtest+${runId}-${i}@example.invalid`,
    studentName: `Load Test ${i}`,
  }));
  const results = await Promise.all(students.map((s) => call(origin, "/api/gatsby/signup", {
    method: "POST",
    body: { ...s, opportunityId: fixtureId },
  })));

  const writeDurations = results.map((r) => r.ms);
  const answered = results.filter((r) => !r.networkError).length;
  const serverErrors = results.filter((r) => r.status >= 500).length;
  const successes = results.filter((r) => r.status === 200);
  const confirmed = successes.filter((r) => r.json?.signup?.slot === "confirmed");
  const waitlisted = successes.filter((r) => r.json?.signup?.slot === "waitlist");

  const emails = successes.map((r) => r.json?.signup?.studentEmail).filter(Boolean);
  const duplicateEmails = emails.length - new Set(emails).size;
  const signupIds = successes.map((r) => r.json?.signup?.id).filter(Boolean);
  const duplicateIds = signupIds.length - new Set(signupIds).size;

  console.log(`  answered ${answered}/${concurrency}  200s ${successes.length}  5xx ${serverErrors}`);
  console.log(`  confirmed ${confirmed.length}  waitlisted ${waitlisted.length}`);

  if (answered !== concurrency) failures.push(`${concurrency - answered} request(s) never got a response`);
  if (successes.length !== concurrency) failures.push(`expected ${concurrency} successful responses, got ${successes.length}`);
  if (serverErrors !== 0) failures.push(`${serverErrors} response(s) were 5xx; expected zero`);
  if (confirmed.length !== capacity) failures.push(`expected exactly ${capacity} confirmed, got ${confirmed.length}`);
  if (waitlisted.length !== concurrency - capacity) failures.push(`expected exactly ${concurrency - capacity} waitlisted, got ${waitlisted.length}`);
  if (duplicateEmails !== 0) failures.push(`${duplicateEmails} duplicate active signup(s) by email`);
  if (duplicateIds !== 0) failures.push(`${duplicateIds} duplicate signup id(s) returned`);

  // 3. what the server itself thinks the counts are --------------------------
  console.log("\n[3/5] re-reading the fixture's counts off the API");
  const listed = await call(origin, "/api/gatsby/opportunities");
  const row = listed.json?.opportunities?.find((o) => o.id === fixtureId) ?? null;
  if (!row) {
    failures.push("the fixture did not come back from GET /api/gatsby/opportunities");
    console.log("  fixture not found in the list");
  } else {
    console.log(`  server says confirmed=${row.confirmedCount} waitlist=${row.waitlistCount} spotsLeft=${row.spotsLeft}`);
    if (row.confirmedCount !== capacity) failures.push(`server-side confirmedCount is ${row.confirmedCount}, expected ${capacity}`);
    if (row.waitlistCount !== concurrency - capacity) failures.push(`server-side waitlistCount is ${row.waitlistCount}, expected ${concurrency - capacity}`);
  }

  // 4. cached public reads ---------------------------------------------------
  console.log(`\n[4/5] sampling ${readSamples} cached public reads`);
  const readDurations = [];
  for (let i = 0; i < readSamples; i += 1) {
    const path = i % 2 === 0 ? "/" : "/leaderboard";
    const res = await call(origin, path, { auth: false });
    readDurations.push(res.ms);
    if (res.status >= 500) failures.push(`cached read ${path} returned ${res.status}`);
  }

  const readStats = summarise("cached read", readDurations);
  const writeStats = summarise("signup (write)", writeDurations);
  console.log("");
  printStats(readStats);
  printStats(writeStats);
  if (readStats.p95 !== null && readStats.p95 >= READ_P95_MS) failures.push(`cached read p95 ${Math.round(readStats.p95)}ms >= ${READ_P95_MS}ms`);
  if (writeStats.p95 !== null && writeStats.p95 >= WRITE_P95_MS) failures.push(`signup p95 ${Math.round(writeStats.p95)}ms >= ${WRITE_P95_MS}ms`);

  // 5. cleanup — this fixture, by id, or nothing at all ----------------------
  console.log("\n[5/5] cleanup");
  await cleanup(origin, fixtureId, fixtureTitle);

  console.log("");
  if (failures.length === 0) {
    console.log("PASS — every assertion held.");
    process.exit(EXIT_OK);
  }
  console.error(`FAIL — ${failures.length} assertion(s) did not hold:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(EXIT_FAILED);
}

/**
 * Deletes exactly one row: the one whose id equals the id create-event handed
 * back AND whose title equals the title this run generated. Both must match a
 * value read back from the server. If either check fails, nothing is deleted
 * and the id is printed so a human can decide. There is deliberately no
 * "delete everything called LOAD TEST" path — that is how a load test eats
 * real data.
 */
async function cleanup(origin, fixtureId, fixtureTitle) {
  const listed = await call(origin, "/api/gatsby/opportunities");
  const match = listed.json?.opportunities?.find((o) => o.id === fixtureId) ?? null;

  if (!match) {
    console.log("  could NOT re-confirm the fixture id against the server, so this script");
    console.log("  cannot prove which row it would be deleting. Leaving the data in place");
    console.log(`  on purpose. Delete it by hand if you want it gone: ${fixtureId}`);
    return;
  }
  if (match.title !== fixtureTitle) {
    console.log(`  id ${fixtureId} came back with title ${JSON.stringify(match.title)},`);
    console.log(`  which is not this run's fixture (${JSON.stringify(fixtureTitle)}). Deleting NOTHING.`);
    return;
  }

  const del = await call(origin, "/api/gatsby/manage/delete-opportunity", {
    method: "POST",
    body: { id: fixtureId },
  });
  if (del.ok) {
    console.log(`  deleted the fixture occurrence ${fixtureId} (its signups cascade with it).`);
    console.log("  NOTE: on the Supabase backend deleting the last shift of an event leaves the");
    console.log("  childless parent event row behind — a known, already-reported limitation.");
  } else {
    console.log(`  delete failed (HTTP ${del.status}). Fixture left in place: ${fixtureId}`);
  }
}

main().catch((error) => {
  console.error("\nharness crashed:", error);
  process.exit(EXIT_FAILED);
});
