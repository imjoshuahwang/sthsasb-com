// Expected refusals must not look like server failures.
//
// POST /api/gatsby/signup answered 500 to "that event has already ended",
// because db.signUp() refuses by throwing and every throw looks the same at
// the HTTP boundary. A 500 tells a bot to retry; a 409 tells it to stop and
// explain. These tests pin the three things that fix depends on:
//   1. the mock throws DataRejection with the right status for each refusal,
//   2. a genuine failure is NOT a DataRejection and still becomes a 500,
//   3. Supabase refuses with the same statuses and the same messages — it
//      cannot be executed here, so that one is checked against its source.

import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";

// Same resolve hook as the other mock tests: extensionless relative
// specifiers, plus a stub for the build-time-only "server-only" alias.
const resolver = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier === "server-only" || specifier === "client-only") {
    return { url: "data:text/javascript,", shortCircuit: true };
  }
  if (specifier.startsWith(".") && !/\\.[mc]?[jt]sx?$/.test(specifier)) {
    const base = new URL(specifier, context.parentURL).href;
    for (const candidate of [base + ".ts", base + "/index.ts", base + ".tsx"]) {
      try { if (existsSync(fileURLToPath(candidate))) return next(candidate, context); } catch {}
    }
  }
  return next(specifier, context);
}
`;
register("data:text/javascript," + encodeURIComponent(resolver));

const { mockDb } = await import("../src/lib/data/mock.ts");
const { DataRejection, isDataRejection } = await import("../src/lib/data/errors.ts");

const ACTOR = "phamm@esuhsd.org";
const student = (n) => ({ studentEmail: `rej${n}@students.esuhsd.org`, studentName: `Student ${n}` });
const shift = (over = {}) => mockDb.createOpportunity({
  title: "Rejection fixture", description: "d", location: "Gym", category: "",
  startsAt: "2026-10-27T22:00:00Z", endsAt: "2026-10-28T00:00:00Z",
  capacity: 5, hoursValue: 2, color: "#111", status: "open", createdBy: ACTOR,
  ...over,
});

/** The route's own logic: DataRejection -> its status, anything else -> 500. */
function statusFor(err) {
  return isDataRejection(err) ? err.status : 500;
}

async function rejectionFrom(fn) {
  try {
    await fn();
  } catch (err) {
    return err;
  }
  assert.fail("expected the signup to be refused, but it succeeded");
}

test("a signup for a shift that no longer exists is a 404, not a 500", async () => {
  const err = await rejectionFrom(() => mockDb.signUp({ opportunityId: "op_nope", ...student(1) }));
  assert.equal(statusFor(err), 404);
  assert.match(err.message, /no longer exists/);
});

test("a signup for a shift that already ended is a 409, not a 500", async () => {
  // Deliberately still `status: "open"` — "over" and "closed" are different
  // refusals and only the second one is visible to the route's pre-check.
  const past = await shift({ startsAt: "2025-10-01T22:00:00Z", endsAt: "2025-10-02T00:00:00Z" });
  const err = await rejectionFrom(() => mockDb.signUp({ opportunityId: past.id, ...student(2) }));
  assert.equal(statusFor(err), 409);
  assert.match(err.message, /already ended/);
});

test("a signup for a closed or unpublished shift is a 409, not a 500", async () => {
  const closed = await shift({ status: "closed" });
  const draft = await shift({ status: "draft" });

  const closedErr = await rejectionFrom(() => mockDb.signUp({ opportunityId: closed.id, ...student(3) }));
  assert.equal(statusFor(closedErr), 409);
  assert.match(closedErr.message, /closed for this event/);

  const draftErr = await rejectionFrom(() => mockDb.signUp({ opportunityId: draft.id, ...student(4) }));
  assert.equal(statusFor(draftErr), 409);
  assert.match(draftErr.message, /isn't open for signups yet/);
});

test("a real failure is still a 500 — the classifier does not swallow broken writes", () => {
  // The shape supabase.ts throws when the database actually rejects a write.
  assert.equal(statusFor(new Error("signups insert failed: connection reset")), 500);
  assert.equal(statusFor(new Error("signup resolution failed after write")), 500);
  assert.equal(statusFor(new TypeError("undefined is not a function")), 500);
  assert.equal(statusFor("not even an error"), 500);
  assert.equal(statusFor(null), 500);
});

test("the classifier survives two module copies, which `instanceof` does not", async () => {
  // Next builds the server and client graphs separately and the test resolve
  // hook loads a third copy; a DataRejection thrown by one copy is not an
  // `instanceof` the class held by another, which would silently turn every
  // refusal back into a 500. This is why isDataRejection duck-types.
  const copy = await import("../src/lib/data/errors.ts?copy=1");
  const fromCopy = new copy.DataRejection(409, "That event has already ended.");

  assert.ok(!(fromCopy instanceof DataRejection), "the two copies really are distinct classes");
  assert.equal(statusFor(fromCopy), 409, "isDataRejection must not depend on class identity");
  assert.ok(copy.isDataRejection(new DataRejection(404, "gone")), "and it works in both directions");
});

// ---------------------------------------------------------------------------
// Supabase: source-level, because it cannot be executed without a database.
// ---------------------------------------------------------------------------

const signUpBody = (file) => {
  const src = readFileSync(new URL(file, import.meta.url), "utf8");
  const start = src.indexOf("async signUp(");
  assert.ok(start > 0, `no signUp found in ${file}`);
  // Up to the next top-level method, which is cancelSignup in both backends.
  const end = src.indexOf("async cancelSignup(", start);
  return src.slice(start, end > start ? end : start + 4000);
};

test("supabase refuses a signup with the same statuses and messages as the mock", () => {
  const mockSrc = signUpBody("../src/lib/data/mock/signups.ts");
  const supaSrc = signUpBody("../src/lib/data/supabase/signups.ts");

  // Every refusal, in both files. A message that drifts on one side only is a
  // divergence a student would see as two different answers to one question.
  // The 409s now live once in core (#97) and both backends must call it.
  const coreSrc = readFileSync(new URL("../src/lib/data/core/index.ts", import.meta.url), "utf8");
  const shared = [
    [409, "Signups are closed for this event."],
    [409, "That event isn't open for signups yet."],
    [409, "That event has already ended."],
  ];
  for (const [status, message] of shared) {
    assert.ok(coreSrc.includes(message), `core lost the message "${message}"`);
    assert.ok(new RegExp(`DataRejection\\(\\s*${status}`).test(coreSrc), `core has no DataRejection(${status}, ...)`);
  }
  for (const [name, body] of [["mock", mockSrc], ["supabase", supaSrc]]) {
    assert.ok(body.includes("assertSignupOpen("), `${name}.signUp no longer calls the shared assertSignupOpen`);
  }
  const notFound = [404, "That opportunity no longer exists."];
  const expected = [notFound, ...shared];
  // The 404 stays inline in each backend (not shared), so check both bodies.
  const [notFoundStatus, notFoundMessage] = notFound;
  for (const [name, body] of [["mock", mockSrc], ["supabase", supaSrc]]) {
    assert.ok(body.includes(notFoundMessage), `${name}.signUp lost the message "${notFoundMessage}"`);
    assert.ok(
      new RegExp(`DataRejection\\(\\s*${notFoundStatus}`).test(body),
      `${name}.signUp has no DataRejection(${notFoundStatus}, ...)`,
    );
  }

  // And no refusal left behind as a plain Error, which would be a 500 again.
  for (const [name, body] of [["mock", mockSrc], ["supabase", supaSrc]]) {
    const plain = [...body.matchAll(/throw new Error\("([^"]+)"\)/g)].map((m) => m[1]);
    for (const [, message] of expected) {
      assert.ok(!plain.includes(message), `${name}.signUp still throws "${message}" as a plain Error`);
    }
  }
});
