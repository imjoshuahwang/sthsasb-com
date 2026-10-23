import { expect, login, STAFF, STUDENT, test } from "./fixtures";

test("student can open today's board on a 375px phone", async ({ page, checkA11y }, info) => {
  test.skip(info.project.name !== "phone", "375px check");
  await login(page, STUDENT);
  await page.goto("/");
  await page.getByRole("link", { name: "Today at lunch" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { name: "Today at lunch" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "LTA table" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Crews" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Shifts" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await checkA11y("today board at 375px");
});

test("staff dashboard links to today's board", async ({ page }) => {
  await login(page, STAFF);
  await page.goto("/admin");
  await page.getByRole("link", { name: "Today at lunch" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { name: "Today at lunch" })).toBeVisible();
});
