import { type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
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

  // Sign up from the board: upcoming cards flip (role=button) to reveal Sign Up.
  await page.goto("/");
  errors.length = 0;
  // The demo student may already hold a seat on some cards; flip until one offers Sign Up.
  const signUp = page.getByRole("button", { name: /^(Sign Up|Join Waitlist)$/ }).filter({ visible: true }).first();
  const cards = page.getByRole("button", { name: /^Show details for/ });
  for (let i = 0; i < Math.min(await cards.count(), 6); i++) {
    await cards.nth(i).click();
    await page.waitForTimeout(600);
    if (await signUp.isVisible().catch(() => false)) break;
  }
  await expect.soft(signUp, `${p} student /: a flipped card offers Sign Up`).toBeVisible();
  if (await signUp.isVisible().catch(() => false)) {
    // Scope to the row just signed up for: seeded seats on earlier rows also show Cancel.
    const href = await signUp.locator("xpath=ancestor::li[1]//a[starts-with(@href,'/o/')]").first().getAttribute("href");
    const row = page.locator("li").filter({ has: page.locator(`a[href="${href}"]`) });
    await signUp.click();
    await expect.soft(row.getByRole("button", { name: /cancel/i }), `${p} student /: signup confirmed (Cancel shown)`).toBeVisible();
    const body = await page.locator("body").innerText();
    expect.soft(BAD_TEXT.test(body), `${p} student /: error page after sign-up click`).toBe(false);
    expect.soft(errors.slice(), `${p} student /: errors after sign-up click`).toEqual([]);
    await page.screenshot({ path: `smoke-results/${p}-student-home-after-signup.png`, fullPage: true });
    // Cancel again so the next project (same in-memory mock server) starts from the seed.
    const cancel = row.getByRole("button", { name: /cancel/i });
    if (await cancel.isVisible().catch(() => false)) {
      await cancel.click();
      const confirm = row.getByRole("button", { name: /^(Cancel signup|Yes|Confirm)/i });
      if (await confirm.isVisible({ timeout: 1500 }).catch(() => false)) await confirm.click();
      await expect.soft(row.getByRole("button", { name: /^(Sign Up|Join Waitlist)$/ }), `${p} student /: Sign Up back after cancelling`).toBeVisible();
    }
  }

  // Detail page /o/[id]: reachable from the board's Archive menu.
  await page.goto("/");
  await page.getByRole("button", { name: /^Archive/ }).click();
  const href = await page.locator('a[href^="/o/"]').first().getAttribute("href");
  expect.soft(href, `${p} student: /o/<id> link in Archive menu`).toBeTruthy();
  if (href) await visit(page, errors, p, "student", { path: href });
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

// Dense workspace tabs carry no page title (the sidebar names the tab), so
// their "main action" is the first visible control or table in <main>.
const TOOL = "main :is(table, input, button, [role=tab]):visible";
const STAFF_ROUTES: Check[] = [
  { path: "/admin" }, { path: "/admin/triage" }, { path: "/admin/signups", primary: TOOL },
  { path: "/admin/hours", primary: TOOL }, { path: "/admin/students", primary: TOOL },
  { path: "/admin/students/atran12%40students.esuhsd.org" }, { path: "/admin/calendar" },
  { path: "/admin/opportunities", primary: TOOL }, { path: "/admin/clubs", primary: TOOL },
  { path: "/admin/settings" }, { path: "/admin/audit", primary: TOOL },
];

test("staff", async ({ page }, info) => {
  const errors = watch(page);
  await login(page, STAFF);
  for (const c of STAFF_ROUTES) await visit(page, errors, info.project.name, "staff", c);
});
