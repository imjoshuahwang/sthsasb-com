import { expect, login, STAFF, STUDENT, test } from "./fixtures";

// Mock state lives in the server process and is shared by the phone and laptop
// projects, so every flow restores what it changed and asserts relatively.

test.beforeEach(async ({ page }) => {
  await login(page, STAFF);
});

test("staff attendance: mark attended, then undo", async ({ page, checkA11y }) => {
  await page.goto("/admin/signups");
  await expect(page.locator("main")).toBeVisible();
  const mark = page.getByRole("button", { name: "Mark attended" }).filter({ visible: true }).first();
  await expect(mark, "a signup row offers Mark attended").toBeVisible();
  await mark.click();
  const attended = page.getByRole("button", { name: "Attended", exact: true }).filter({ visible: true }).first();
  await expect(attended).toBeVisible();
  // The undo toast arrives after the server action settles; axe must see it fully faded in.
  await expect(page.locator("[data-sonner-toast]").getByRole("button", { name: "Undo" })).toBeVisible();
  await checkA11y("/admin/signups after marking attended");
  // One tap, no confirm step: a ticked row toggles back the same way.
  await attended.click();
  await expect(page.getByRole("button", { name: "Mark attended" }).filter({ visible: true }).first()).toBeVisible();
});

test("staff attendance: mark all present, then undo the whole bulk", async ({ page, checkA11y }) => {
  await page.goto("/admin/signups");
  const totals = page.getByTestId("attendance-totals");
  await expect(totals).toBeVisible();
  const read = async () => {
    const m = (await totals.innerText()).match(/(\d+)\/(\d+) attended · ([\d.]+)h/);
    return m ? { attended: Number(m[1]), total: Number(m[2]), hours: Number(m[3]) } : null;
  };
  await expect.poll(read).not.toBeNull();
  const before = (await read())!;
  const markAll = page.getByRole("button", { name: "Mark all present" });
  // The seed always leaves at least one confirmed signup unmarked; fail loudly if not.
  await expect(markAll).toBeEnabled();
  await markAll.click();
  await expect(totals).toHaveText(new RegExp(`^${before.total}/${before.total} attended`));
  await expect.poll(async () => (await read())?.hours ?? -1).toBeGreaterThanOrEqual(before.hours);
  await expect(page.getByText(/marked present\./).first()).toBeVisible();
  await checkA11y("/admin/signups after mark all present");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(totals).toHaveText(`${before.attended}/${before.total} attended · ${before.hours}h`);
});

test("staff triage: decide a single card, then undo the deck", async ({ page, checkA11y }) => {
  await page.goto("/admin/triage");
  await checkA11y("/admin/triage grid");
  await page.goto("/admin/triage");
  const kinds = page.locator("main button").filter({ hasText: /\d/ }).filter({ hasNot: page.locator("svg") });
  await expect(kinds.first(), "triage shows a deck with cards").toBeVisible();
  await kinds.first().click();
  const left = page.getByText(/\d+ left/);
  await expect(left).toBeVisible();
  const before = Number((await left.innerText()).match(/\d+/)![0]);
  await page.getByRole("button", { name: "Remind later" }).filter({ visible: true }).first().click();
  if (before >= 2) {
    // The deck stays open, so its session history offers an undo.
    await expect(left).toHaveText(new RegExp(`^${before - 1} left`));
    const undo = page.getByRole("button", { name: "Undo this deck" });
    await expect(undo).toBeVisible();
    await undo.click();
    await expect(left).toHaveText(new RegExp(`^${before} left`));
  } else {
    await expect(page.getByText(/Queue clear/).first()).toBeVisible();
  }
});

test("staff triage deck passes axe (#170: contrast + label-content-name-mismatch)", async ({ page, checkA11y }) => {
  await page.goto("/admin/triage");
  await page.locator("main button").filter({ hasText: /\d/ }).first().click();
  await checkA11y("/admin/triage deck");
});

test("staff triage: approve all hours requests with a preview, then one undo (#157)", async ({ page, checkA11y }) => {
  await page.goto("/admin/triage");
  const tile = page.locator("main button").filter({ hasText: "Hours requests" });
  await expect(tile, "seed has pending hours requests").toBeVisible();
  const count = async () => Number((await tile.innerText()).match(/\d+/)![0]);
  const before = await count();
  expect(before).toBeGreaterThanOrEqual(2);
  await tile.click();
  await page.getByRole("button", { name: `Approve all ${before}` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("list", { name: "Requests to approve" }).getByRole("listitem")).toHaveCount(before);
  await expect(dialog.getByText(/^\+\d+h$/).first()).toBeVisible();
  await checkA11y("hours-request bulk approve preview");
  await dialog.getByRole("button", { name: `Approve ${before}`, exact: true }).click();
  await expect(page.getByText(`Approved ${before}`, { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Queue clear")).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect(page.getByText(`Undid ${before} approvals`).first()).toBeVisible();
  await page.goto("/admin/triage");
  await expect(page.locator("main button").filter({ hasText: "Hours requests" })).toContainText(String(before));
});

test("staff bulk hours: confirm step, apply to two students, then one-click undo", async ({ page, checkA11y }) => {
  await page.goto("/admin/hours");
  const boxes = page.getByRole("checkbox", { name: /^Select (?!all)/i }).filter({ visible: true });
  await expect(boxes.first()).toBeVisible();
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  await page.getByRole("button", { name: "Adjust hours" }).click();
  await page.getByLabel("Hours", { exact: true }).fill("1");
  await page.getByLabel(/^Note/).fill("smoke bulk");
  await checkA11y("bulk adjust dialog");
  await page.getByRole("button", { name: /^Adjust 2 / }).click();
  await expect(page.getByRole("heading", { name: "Add +1h to 2 people?" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Selected students" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm +1h for 2" }).click();
  await expect(page.getByRole("heading", { name: "+1h applied to 2 people" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Undid 2 adjustments").first()).toBeVisible();
});

test("staff CSV download from the audit log and hours roster", async ({ page, checkA11y }) => {
  for (const path of ["/admin/hours", "/admin/opportunities"]) {
    await page.goto(path);
    const btn = page.getByRole("button", { name: "Export CSV" }).filter({ visible: true }).first();
    await expect(btn).toBeEnabled();
    await checkA11y(path);
    const [download] = await Promise.all([page.waitForEvent("download"), btn.click()]);
    expect(download.suggestedFilename()).toMatch(/^asb-.*\.csv$/);
  }
});

test("staff print report hides the shell and starts at the left edge (#159)", async ({ page }) => {
  await page.setViewportSize({ width: 701, height: 900 }); // Letter minus 0.6in margins
  await page.goto("/admin/print");
  const table = page.locator("table").first();
  await expect(table).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("aside")).toBeHidden();
  await expect(page.locator("header")).toBeHidden();
  const box = (await table.boundingBox())!;
  expect(box.x, "no leftover shell offset").toBe(0);
  expect(box.x + box.width, "table is not clipped").toBeLessThanOrEqual(701);
});

test("staff tables grid shows weekly LTA done / not run, toggles, and passes axe (#152)", async ({ page, checkA11y }, info) => {
  // Own table, unique per project, deleted at the end: mock state is shared across projects.
  const name = `Grid ${info.project.name} ${Date.now() % 100000}`;
  await page.goto("/admin/tables");
  await expect(page.getByRole("heading", { name: "Tables", exact: true })).toBeVisible();
  await expect(page).toHaveTitle(/./);
  await page.getByLabel("New table name").fill(name);
  await page.getByRole("button", { name: "Add table" }).click();
  await expect(page.getByLabel(`Rename ${name}`)).toBeVisible();

  const row = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name, exact: true }) });
  await expect(row).toHaveCount(1);
  const thisWeek = (await page.locator('th[aria-current="date"]').textContent())!.trim();
  const cell = row.locator(`button[aria-label^="${name}, week of ${thisWeek}:"]`);
  await expect(cell).toHaveAttribute("aria-pressed", "false");
  await expect(cell).toHaveAccessibleName(/: not run$/);
  await expect(page).toHaveTitle(/./); // the refresh after a toggle briefly drops <title>
  await checkA11y("/admin/tables grid, LTA not run");

  await cell.click();
  await expect(cell).toHaveAttribute("aria-pressed", "true");
  await expect(cell).toHaveAccessibleName(/: done$/);
  await expect(page).toHaveTitle(/./); // the refresh after a toggle briefly drops <title>
  await checkA11y("/admin/tables grid, LTA done");

  await cell.click();
  await expect(cell).toHaveAttribute("aria-pressed", "false");

  page.once("dialog", (d) => d.accept());
  await page.locator("article").filter({ has: page.getByLabel(`Rename ${name}`) }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByLabel(`Rename ${name}`)).toHaveCount(0);
});

test("staff issues a one-time reset code; the student reset screen is reachable", async ({ page, checkA11y }) => {
  // Redeeming is covered by src/lib/auth/__tests__/reset-codes.test.ts: the production build
  // fails closed without the distributed throttle (which needs Supabase), so smoke stops at the form.
  await page.goto("/admin/settings?tab=security");
  await page.getByLabel("Student email").fill(STUDENT.email);
  await page.getByRole("button", { name: "Get reset code" }).click();
  const status = page.getByRole("status").filter({ hasText: `Code for ${STUDENT.email}` });
  await expect(status).toBeVisible();
  expect((await status.locator("strong").innerText()).trim()).toMatch(/^\d{6}$/);
  await expect(page).toHaveTitle(/./);
  await checkA11y("/admin/settings security tab with a code");

  await page.getByLabel("Student email").fill("nobody@students.esuhsd.org");
  await page.getByRole("button", { name: "Get reset code" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ }).first()).toBeVisible();

  await page.goto("/login/reset");
  for (const name of ["School email", "6-digit code", "New password"]) await expect(page.getByLabel(name)).toBeVisible();
  await expect(page.getByRole("button", { name: "Set new password" })).toBeVisible();
  await checkA11y("/login/reset");
});

test("staff hours roster passes axe (#170: aria + button-name)", async ({ page, checkA11y }) => {
  await page.goto("/admin/hours");
  await checkA11y("/admin/hours");
});

test("staff walk-in: search a student, add them, see them on the roster", async ({ page }) => {
  await page.goto("/admin/signups");
  const picker = page.getByRole("combobox").first();
  await picker.click();
  await expect(page.getByRole("option").first()).toBeVisible();
  const total = await page.getByRole("option").count();
  expect(total, "opportunities to choose from").toBeGreaterThan(0);
  await page.keyboard.press("Escape");

  // Mock state is shared by both projects: take the first shift with room and the first demo
  // student the server accepts. A full shift must refuse inline instead.
  // Mock walk-ins without an account show their email as the roster name, so match either.
  const candidates = ["Gia", "Felix", "Elena", "Devan", "Casey", "Bailey"];
  const emailOf: Record<string, string> = { Gia: "gsingh22", Felix: "fkim11", Elena: "egarcia90", Devan: "dpatel78", Casey: "cnguyen56", Bailey: "blee34" };
  let added = "";
  let refusedInline = false;
  for (let i = 0; i < total; i++) {
    if (i > 0) {
      await picker.click();
      await page.getByRole("option").nth(i).click();
    }
    const search = page.getByRole("searchbox", { name: "Search students to add a walk-in" });
    await expect(search).toBeVisible();
    await search.fill("zz");
    await expect(page.getByTestId("walk-in-matches")).toHaveCount(0);
    for (const first of candidates) {
      await search.fill(first);
      const add = page.getByRole("button", { name: new RegExp(`^Add walk-in ${first}`) });
      await expect(add).toBeVisible();
      const name = (await add.getAttribute("aria-label"))!.replace("Add walk-in ", "");
      if ((await page.getByText(new RegExp(`^(${name}|${emailOf[first]}@.*)`)).count()) > 1) continue; // already on this roster

      const box = (await add.boundingBox())!;
      expect(box.height, "44px tap target").toBeGreaterThanOrEqual(44);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, "no horizontal scroll").toBeLessThanOrEqual(0);

      await add.click();
      const refused = page.getByRole("alert").filter({ hasText: /\S/ });
      const gone = page.getByTestId("walk-in-matches");
      await expect.poll(async () => (await refused.count()) + ((await gone.count()) === 0 ? 1 : 0)).toBeGreaterThan(0);
      if ((await gone.count()) === 0) { added = `${name}|${emailOf[first]}@`; break; }
      refusedInline = true;
      break; // a refusal (full shift, waitlisted student) is the same for every candidate here: next shift
    }
    if (added) break;
  }
  expect(refusedInline || added, "walk-in either lands or refuses inline").toBeTruthy();
  expect(added, "a shift with room took a walk-in").not.toBe("");
  await expect(page.getByText(new RegExp(`^(${added})`)).filter({ visible: true }).first()).toBeVisible();
});
