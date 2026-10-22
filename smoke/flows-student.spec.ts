import { expect, login, STUDENT, test } from "./fixtures";

test("student signs up from the board, then cancels", async ({ page, checkA11y }) => {
  await login(page, STUDENT);
  await page.goto("/");
  const signUp = page.getByRole("button", { name: /^(Sign Up|Join Waitlist)$/ }).filter({ visible: true }).first();
  await expect(page.getByRole("heading", { name: "Opportunities" })).toBeVisible();
  // Seed: the demo student holds one seat and the other cards are open. Where cards
  // flip (phone), flip the first card that is not already the student's.
  const flip = page.getByRole("button", { name: /^Show details for/ });
  if ((await flip.count()) > 0 && !(await signUp.isVisible())) {
    await flip.nth(1).click();
  }
  await expect(signUp, "a flipped card offers Sign Up").toBeVisible();
  await checkA11y("/ with flipped card");
  await signUp.click();
  const cancel = page.getByRole("button", { name: /cancel/i }).filter({ visible: true }).first();
  await expect(cancel, "signup confirmed (Cancel shown)").toBeVisible();
  await cancel.click();
  await page.getByRole("button", { name: /^(Cancel signup|Yes|Confirm)/i }).filter({ visible: true }).first().click();
  await expect(signUp, "Sign Up is back after cancelling").toBeVisible();
});
