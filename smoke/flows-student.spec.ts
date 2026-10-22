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
  // Scope to the row just signed up for: the seed student already holds other seats whose Cancel comes first.
  const href = await signUp.locator("xpath=ancestor::li[1]//a[starts-with(@href,'/o/')]").first().getAttribute("href");
  const row = page.locator("li").filter({ has: page.locator(`a[href="${href}"]`) });
  await signUp.click();
  const cancel = row.getByRole("button", { name: /cancel/i });
  await expect(cancel, "signup confirmed (Cancel shown)").toBeVisible();
  await cancel.click();
  await row.getByRole("button", { name: /^(Cancel signup|Yes|Confirm)/i }).click();
  await expect(row.getByRole("button", { name: /^(Sign Up|Join Waitlist)$/ }), "Sign Up is back after cancelling").toBeVisible();
});
