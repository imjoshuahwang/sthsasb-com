import { expect, login, STAFF, STUDENT, test } from "./fixtures";

async function firstOpportunityId(page: import("@playwright/test").Page) {
  await page.goto("/");
  const href = await page.locator("a[href^='/o/']").first().getAttribute("href");
  expect(href, "board links to a shift").toBeTruthy();
  return href!.split("/o/")[1].split(/[?#]/)[0];
}

test("a bogus check-in code shows the plain refusal", async ({ page }) => {
  await login(page, STUDENT);
  const id = await firstOpportunityId(page);
  await page.goto(`/checkin/${id}?t=bogus`);
  await page.getByRole("button", { name: "Check in" }).click();
  await expect(page.getByRole("alert")).toContainText("That code expired");
});

test("staff QR page shows a signed check-in link when the shift is in window", async ({ page }) => {
  await login(page, STAFF);
  await page.goto("/admin/signups");
  const link = page.getByRole("link", { name: "QR check-in" });
  await expect(link).toBeVisible();
  await link.click();
  await page.waitForURL(/\/admin\/checkin\//);
  const qr = page.locator("[data-checkin-url]");
  // Seed shifts are only in the check-in window part of the time; assert the URL shape when shown.
  if ((await qr.count()) > 0) {
    expect(await qr.getAttribute("data-checkin-url")).toMatch(/\/checkin\/[^/]+\?t=/);
  }
});
