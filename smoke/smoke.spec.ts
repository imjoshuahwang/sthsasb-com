import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";

const STUDENT = { email: "atran12@students.esuhsd.org", password: "smoke-student-pass" };
const STAFF = { email: "phamma@esuhsd.org", password: "smoke-staff-pass" };
const BAD_TEXT = /Application error|This page could not be found|Something went wrong/;

type Check = { path: string; primary?: string };

function slug(p: string) {
  return p.replace(/^\//, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/-$/, "") || "home";
}

function watch(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console.error: ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 200)}`));
  return errors;
}

async function overflowReport(page: Page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const sw = document.documentElement.scrollWidth;
    if (sw <= vw) return null;
    const sel = (el: Element) => {
      let s = el.tagName.toLowerCase();
      if (el.id) s += `#${el.id}`;
      const c = (el.getAttribute("class") || "").trim().split(/\s+/).slice(0, 3).join(".");
      if (c) s += `.${c}`;
      return s;
    };
    const wide = [...document.querySelectorAll("body *")]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.right > vw + 1)
      .sort((a, b) => b.r.right - a.r.right)
      .slice(0, 4)
      .map(({ el, r }) => `${sel(el)} (right=${Math.round(r.right)})`);
    return `scrollWidth ${sw} > ${vw}; widest: ${wide.join(" | ")}`;
  });
}

async function visit(page: Page, errors: string[], project: string, role: string, c: Check) {
  errors.length = 0;
  const label = `${project} ${role} ${c.path}`;
  const resp = await page.goto(c.path, { waitUntil: "load" });
  await page.waitForLoadState("networkidle").catch(() => {});
  const final = page.url().replace(/^https?:\/\/[^/]+/, "");
  expect.soft(resp?.status() ?? 0, `${label}: HTTP status (final ${final})`).toBeLessThan(400);
  const body = (await page.locator("body").innerText()).slice(0, 8000);
  expect.soft(BAD_TEXT.test(body), `${label}: error page text (final ${final})`).toBe(false);
  await expect.soft(page.locator("main").first(), `${label}: main visible (final ${final})`).toBeVisible();
  const primary = c.primary ?? "h1";
  await expect.soft(page.locator(primary).first(), `${label}: primary "${primary}" visible (final ${final})`).toBeVisible();
  if (project === "phone") {
    expect.soft(await overflowReport(page), `${label}: horizontal overflow (final ${final})`).toBeNull();
  }
  expect.soft(errors.slice(), `${label}: console/page errors`).toEqual([]);
  fs.mkdirSync("smoke-results", { recursive: true });
  await page.screenshot({ path: `smoke-results/${project}-${role}-${slug(c.path)}.png`, fullPage: true });
}

async function login(page: Page, who: { email: string; password: string }) {
  await page.goto("/login");
  await page.fill("#signin-email", who.email);
  await page.fill("#signin-password", who.password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20_000 });
}

test("anonymous", async ({ page }, info) => {
  const errors = watch(page);
  for (const path of ["/login", "/", "/welcome"]) {
    await visit(page, errors, info.project.name, "anon", { path });
  }
});

test("student", async ({ page }, info) => {
  const errors = watch(page);
  const p = info.project.name;
  await login(page, STUDENT);
  for (const path of ["/", "/welcome", "/me"]) await visit(page, errors, p, "student", { path });

  let href: string | null = null;
  for (const from of ["/", "/welcome", "/me", "/clubs", "/leaderboard"]) {
    await page.goto(from);
    const oLink = page.locator('a[href^="/o/"]').first();
    if (await oLink.count()) { href = await oLink.getAttribute("href"); break; }
  }
  expect.soft(href, `${p} student: an /o/<id> link exists on / /welcome /me /clubs /leaderboard (falling back to seeded /o/op_00rt)`).toBeTruthy();
  href ??= "/o/op_00rt";
  if (href) {
    await visit(page, errors, p, "student", { path: href });
    const btn = page.getByRole("button", { name: /sign ?up/i }).first();
    if (await btn.isVisible().catch(() => false)) {
      errors.length = 0;
      await btn.click();
      await page.waitForLoadState("networkidle").catch(() => {});
      const body = await page.locator("body").innerText();
      expect.soft(BAD_TEXT.test(body), `${p} student ${href}: error page after sign-up click`).toBe(false);
      expect.soft(errors.slice(), `${p} student ${href}: errors after sign-up click`).toEqual([]);
      await page.screenshot({ path: `smoke-results/${p}-student-${slug(href)}-after-signup.png`, fullPage: true });
    }
  }
  for (const path of ["/leaderboard", "/clubs", "/clubs/form"]) await visit(page, errors, p, "student", { path });

  // Logout: the control may live in a profile menu.
  await page.goto("/me");
  const out = page.getByRole("button", { name: /sign out|log ?out/i }).first();
  for (const re of [/open navigation/i, /atran12|alex tran/i]) {
    if (await out.isVisible().catch(() => false)) break;
    const opener = page.getByRole("button", { name: re }).first();
    if (await opener.isVisible().catch(() => false)) await opener.click();
  }
  await out.waitFor({ state: "visible", timeout: 3000 }).catch(() => {});
  const visible = await out.isVisible().catch(() => false);
  expect.soft(visible, `${p} student: logout control visible on /me`).toBe(true);
  if (visible) {
    await out.click();
    await page.waitForLoadState("load");
    const path = new URL(page.url()).pathname;
    expect.soft(["/login", "/", "/welcome"], `${p} student: after logout landed on ${path}`).toContain(path);
  }
});

const STAFF_ROUTES = [
  "/admin", "/admin/triage", "/admin/signups", "/admin/hours", "/admin/students",
  "/admin/students/atran12%40students.esuhsd.org", "/admin/calendar", "/admin/opportunities",
  "/admin/clubs", "/admin/settings", "/admin/audit",
];

test("staff", async ({ page }, info) => {
  const errors = watch(page);
  await login(page, STAFF);
  for (const path of STAFF_ROUTES) await visit(page, errors, info.project.name, "staff", { path });
});
