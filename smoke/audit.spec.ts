import { expect, test } from "@playwright/test";

// #138/#165: audit timestamps must render identically on the server and in a
// browser in another timezone, or React throws hydration error #418.
test.use({ timezoneId: "Asia/Tokyo" });

test("audit log hydrates cleanly when browser TZ differs from the server", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") errors.push(`console.${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));

  await page.goto("/login");
  await page.fill("#signin-email", "phamma@esuhsd.org");
  await page.fill("#signin-password", "smoke-staff-pass");
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20_000 });

  await page.goto("/admin/audit");
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
  // A row with a school-time stamp must render, so an empty log cannot pass vacuously.
  await expect(page.getByRole("cell").filter({ hasText: /\b(PDT|PST)\b/ }).first()).toBeVisible();
  await page.waitForLoadState("networkidle").catch(() => {});
  expect(errors).toEqual([]);
});
