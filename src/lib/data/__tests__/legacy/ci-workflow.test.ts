/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- ported verbatim from plain-node tests (#101); assertions unchanged.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

const workflow = await readFile(
  new URL("../../../../../.github/workflows/release-gate.yml", import.meta.url),
  "utf8",
);

test("release gate remains a least-privilege mock-backend quality check", () => {
  assert.match(workflow, /^  pull_request:$/m);
  assert.match(workflow, /^    branches: \[main\]$/m);
  assert.match(workflow, /^  contents: read$/m);
  assert.match(workflow, /^  cancel-in-progress: true$/m);
  assert.match(workflow, /^    timeout-minutes: 20$/m);
  assert.match(workflow, /^      DATA_BACKEND: mock$/m);
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40}/);
  assert.match(workflow, /node-version: 22/);
  assert.match(workflow, /cache: npm/);
  for (const command of ["npm ci", "npm run lint", "npm run typecheck", "npm run schema:check", "npm run schema:types:check", "npm test", "npm run build"]) {
    assert.match(workflow, new RegExp(`run: ${command}`));
  }
});
