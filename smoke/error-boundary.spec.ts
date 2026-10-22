import { expect, test } from "./fixtures";

test("error boundary renders on a forced failure", async ({ page, problems }) => {
  await page.goto("/smoke-boom");
  await expect(page.getByRole("heading", { name: /This page didn.t load/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByText("Back to opportunities")).toBeVisible();
  // The forced throw is expected to log; anything else still fails the test.
  problems.splice(0, problems.length, ...problems.filter((p) => !/smoke: forced failure|Server Components render|React error #441|500/.test(p)));
});
