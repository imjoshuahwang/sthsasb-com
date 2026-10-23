import { expect, login, STUDENT, test } from "./fixtures";

test("signed-in phone home leads with hours vs goal above the fold", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "375x812 only");
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page, STUDENT);
  await page.goto("/");
  const ring = page.getByRole("progressbar", { name: /hours goal/i });
  await expect(ring).toBeVisible();
  expect(await ring.getAttribute("aria-valuetext")).toMatch(/^[\d.]+ of \d+ hours/);
  const box = await ring.boundingBox();
  expect(box!.y + box!.height, "ring sits above the fold").toBeLessThan(812);
  await expect(page.getByText(/^of \d+ hours$/)).toBeVisible();
  // Hours come first, the board after.
  const board = await page.getByRole("heading", { name: "Opportunities" }).boundingBox();
  expect(box!.y).toBeLessThan(board!.y);
});

test("signed-out home has no hours ring", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Opportunities" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});
