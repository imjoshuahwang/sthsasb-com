import { expect, login, STUDENT, test } from "./fixtures";

test("student signs up from the board, then cancels", async ({ page, checkA11y }) => {
  await login(page, STUDENT);
  await page.goto("/");
  const signUp = page.getByRole("button", { name: /^(Sign Up|Join Waitlist)$/ }).filter({ visible: true }).first();
  const cards = page.getByRole("button", { name: /^Show details for/ });
  await expect(page.getByRole("heading", { name: "Opportunities" })).toBeVisible();
  for (let i = 0; i < Math.min(await cards.count(), 6) && !(await signUp.isVisible()); i++) {
    await cards.nth(i).click();
    await page.waitForTimeout(600);
    if (await signUp.isVisible().catch(() => false)) break;
  }
  await expect(signUp, "a flipped card offers Sign Up").toBeVisible();
  await checkA11y("/ with flipped card");
  await signUp.click();
  const cancel = page.getByRole("button", { name: /cancel/i }).filter({ visible: true }).first();
  await expect(cancel, "signup confirmed (Cancel shown)").toBeVisible();
  await cancel.click();
  const confirm = page.getByRole("button", { name: /^(Cancel signup|Yes|Confirm)/i }).filter({ visible: true }).first();
  if (await confirm.isVisible({ timeout: 1500 }).catch(() => false)) await confirm.click();
  await expect(signUp, "Sign Up is back after cancelling").toBeVisible();
});
