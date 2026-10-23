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
