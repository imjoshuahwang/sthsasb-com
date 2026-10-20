#!/usr/bin/env node
// Fire N concurrent GETs at a base URL and report status counts + latency.
// Usage: node scripts/load-smoke.mjs <baseUrl> [concurrency=300] [paths=/,/leaderboard]
// Signed-out reads only; it never logs in or writes. Point it at a preview,
// not production during school hours.
const [base, nArg = "300", pathsArg = "/,/leaderboard"] = process.argv.slice(2);
if (!base) { console.error("usage: node scripts/load-smoke.mjs <baseUrl> [n] [paths]"); process.exit(2); }
const n = Number(nArg);
const paths = pathsArg.split(",");
const one = async (i) => {
  const url = new URL(paths[i % paths.length], base);
  const t = performance.now();
  try {
    const res = await fetch(url, { redirect: "manual" });
    await res.arrayBuffer();
    return { status: res.status, ms: performance.now() - t };
  } catch (e) {
    return { status: `ERR ${e.cause?.code ?? e.message}`, ms: performance.now() - t };
  }
};
const started = performance.now();
const results = await Promise.all(Array.from({ length: n }, (_, i) => one(i)));
const ms = results.map((r) => r.ms).sort((a, b) => a - b);
const pct = (p) => ms[Math.min(ms.length - 1, Math.floor((p / 100) * ms.length))].toFixed(0);
const statuses = {};
for (const r of results) statuses[r.status] = (statuses[r.status] ?? 0) + 1;
console.log(`${n} requests in ${(performance.now() - started).toFixed(0)}ms`, statuses);
console.log(`p50 ${pct(50)}ms  p95 ${pct(95)}ms  p99 ${pct(99)}ms  max ${ms.at(-1).toFixed(0)}ms`);
process.exit(results.every((r) => typeof r.status === "number" && r.status < 500) ? 0 : 1);
