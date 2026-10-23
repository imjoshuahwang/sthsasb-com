import { expect, login, STAFF, STUDENT, test } from "./fixtures";

// Mock state is shared by the phone and laptop projects and the server process, so the
// table name is unique per project and the flow deletes its table at the end.

test("staff builds a table and marks this week done; the student sees both", async ({ page, browser }, info) => {
  const name = `Smoke ${info.project.name} ${Date.now() % 100000}`;
  await login(page, STAFF);
  await page.goto("/admin/tables");
  await page.getByLabel("New table name").fill(name);
  await page.getByRole("button", { name: "Add table" }).click();
  await expect(page.getByLabel(`Rename ${name}`)).toBeVisible();

  await page.getByLabel(`Add a student to ${name}`).selectOption({ label: "Alex Tran" });
  await expect(page.getByRole("button", { name: "Remove Alex Tran" })).toBeVisible();

  // Student has not been marked yet.
  const student = await browser.newContext({ ...info.project.use });
  const sp = await student.newPage();
  await login(sp, STUDENT);
  await sp.goto("/");
  await expect(sp.getByRole("heading", { name: "My table" })).toBeVisible();
  await expect(sp.getByText(name)).toBeVisible();
  await expect(sp.locator("#main").getByText("Alex Tran", { exact: true })).toBeVisible();
  await expect(sp.getByText("Not yet")).toBeVisible();

  const thisWeek = (await page.locator('th[aria-current="date"]').textContent())!.trim();
  const cell = page.locator(`button[aria-label^="${name}, week of ${thisWeek}:"]`);
  await cell.click();
  await expect(cell).toHaveAttribute("aria-pressed", "true");

  await sp.reload();
  await expect(sp.getByRole("heading", { name: "This week's LTA" })).toBeVisible();
  await expect(sp.getByText("Done", { exact: true })).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.locator("article").filter({ has: page.getByLabel(`Rename ${name}`) }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByLabel(`Rename ${name}`)).toHaveCount(0);
  await sp.reload();
  await expect(sp.getByRole("heading", { name: "My table" })).toHaveCount(0);
  await student.close();
});

const DAY_MS = 86_400_000;
const utc = (key: string) => new Date(`${key}T00:00:00Z`);
const plus = (key: string, n: number) => new Date(utc(key).getTime() + n * DAY_MS).toISOString().slice(0, 10);
const short = (key: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(utc(key));
const withWeekday = (key: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(utc(key));
const pacificMonday = () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  return plus(today, -((utc(today).getUTCDay() + 6) % 7));
};

test("advisor swaps two tables on the rota; the grid and the member's next LTA follow", async ({ page, browser }, info) => {
  const stamp = `${info.project.name} ${Date.now() % 100000}`;
  const [a, b] = [`Rota A ${stamp}`, `Rota B ${stamp}`];
  const nextMon = plus(pacificMonday(), 7);
  const afterMon = plus(nextMon, 7);

  await login(page, STAFF);
  await page.goto("/admin/tables");
  for (const name of [a, b]) {
    await page.getByLabel("New table name").fill(name);
    await page.getByRole("button", { name: "Add table" }).click();
    await expect(page.getByLabel(`Rename ${name}`)).toBeVisible();
  }
  await page.getByLabel(`Add a student to ${a}`).selectOption({ label: "Alex Tran" });
  await expect(page.getByRole("button", { name: "Remove Alex Tran" })).toBeVisible();

  const weekSelect = (monday: string) => page.getByLabel(`Table for week of ${short(monday)}`, { exact: true });
  await weekSelect(nextMon).selectOption({ label: a });
  await expect(weekSelect(nextMon)).toHaveValue(/.+/);
  await weekSelect(afterMon).selectOption({ label: b });
  await expect(weekSelect(afterMon)).toHaveValue(/.+/);

  const cell = (name: string, monday: string) => page.getByRole("button", { name: `${name}, week of ${short(monday)}: not run, scheduled` });
  await expect(cell(a, nextMon)).toBeVisible();
  await expect(cell(b, afterMon)).toBeVisible();

  const student = await browser.newContext({ ...info.project.use });
  const sp = await student.newPage();
  await login(sp, STUDENT);
  await sp.goto("/");
  await expect(sp.getByText(`Next LTA ${withWeekday(plus(nextMon, 1))}`)).toBeVisible();

  await page.getByLabel("Swap first table").selectOption({ label: a });
  await page.getByLabel("Swap second table").selectOption({ label: b });
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(cell(a, afterMon)).toBeVisible();
  await expect(cell(b, nextMon)).toBeVisible();
  await expect(cell(a, nextMon)).toHaveCount(0);

  await sp.reload();
  await expect(sp.getByText(`Next LTA ${withWeekday(plus(afterMon, 1))}`)).toBeVisible();

  page.on("dialog", (d) => d.accept());
  for (const name of [a, b]) {
    await page.locator("article").filter({ has: page.getByLabel(`Rename ${name}`) }).getByRole("button", { name: "Delete" }).click();
    await expect(page.getByLabel(`Rename ${name}`)).toHaveCount(0);
  }
  await student.close();
});
