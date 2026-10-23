import { expect, login, STUDENT, test } from "./fixtures";

test("student opens the notification bell", async ({ page, checkA11y }) => {
  await login(page, STUDENT);
  await page.goto("/");
  const bell = page.getByRole("button", { name: /^Notifications/ }).filter({ visible: true }).first();
  await expect(bell).toBeVisible();
  await bell.click();
  await expect(page.getByText("Nothing yet.")).toBeVisible();
  await checkA11y("/ with notification popover");
});
