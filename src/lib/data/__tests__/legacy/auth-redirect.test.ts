/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- ported verbatim from plain-node tests (#101); assertions unchanged.
import assert from "node:assert/strict";
import { test } from "vitest";
import { resolveRedirect } from "@/lib/auth/redirect";

test("staff and admins return to the admin dashboard after a student-page sign-in", () => {
  assert.equal(resolveRedirect("/", "admin"), "/admin");
  assert.equal(resolveRedirect("/me", "staff"), "/admin");
  assert.equal(resolveRedirect("/leaderboard", "admin"), "/admin");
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
