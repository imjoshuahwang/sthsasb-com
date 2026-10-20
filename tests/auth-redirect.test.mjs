import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/auth/redirect.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
});
const { resolveRedirect } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`,
);

test("staff and admins return to the admin dashboard after a student-page sign-in", () => {
  assert.equal(resolveRedirect("/", "admin"), "/admin");
  assert.equal(resolveRedirect("/me", "staff"), "/admin");
  assert.equal(resolveRedirect("/clubs/form", "admin"), "/admin");
  assert.equal(resolveRedirect("/admin/hours", "staff"), "/admin/hours");
});

test("students retain safe student destinations and cannot enter admin routes", () => {
  assert.equal(resolveRedirect("/me", "student"), "/me");
  assert.equal(resolveRedirect("/admin/hours", "student"), "/me");
});

test("with no next param, students land on /me and staff/admins on /admin", () => {
  assert.equal(resolveRedirect(null, "student"), "/me");
  assert.equal(resolveRedirect("", "student"), "/me");
  assert.equal(resolveRedirect("//evil.example", "student"), "/me");
  assert.equal(resolveRedirect(null, "staff"), "/admin");
  assert.equal(resolveRedirect(null, "admin"), "/admin");
});
