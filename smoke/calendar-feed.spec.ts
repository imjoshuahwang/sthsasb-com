import { expect, login, STUDENT, test } from "./fixtures";

test("/me issues a calendar link once and regenerating revokes the old one", async ({ page }) => {
  // A repeat run (or the other viewport project) already has a link, so Regenerate asks first.
  page.on("dialog", (d) => d.accept());
  await login(page, STUDENT);
  await page.goto("/me");
  const section = page.getByRole("region", { name: "Calendar feed" });

  await section.getByRole("button", { name: /^(get calendar|regenerate) link$/i }).click();
  const field = section.getByLabel(/private link/i);
  await expect(field).toBeVisible();
  const first = new URL(await field.inputValue()).pathname;
  expect(first).toMatch(/^\/api\/calendar\/[\w-]+\.ics$/);

  const ok = await page.request.get(first);
  expect(ok.status()).toBe(200);
  expect(ok.headers()["content-type"]).toContain("text/calendar");

  await section.getByRole("button", { name: /^regenerate link$/i }).click();
  await expect(async () => {
    const second = new URL(await field.inputValue()).pathname;
    expect(second).not.toBe(first);
  }).toPass();

  expect((await page.request.get(first)).status()).toBe(404);
});
