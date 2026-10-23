import { expect, login, STAFF, STUDENT, test } from "./fixtures";

// Mock state is shared by the phone and laptop projects, so the crew gets a
// unique name per run and the member is removed again at the end.

test("staff crews: create a crew, add a member and a weekly practice", async ({ page, checkA11y }, info) => {
  await login(page, STAFF);
  const name = `Smoke skit ${info.project.name} ${Date.now()}`;
  await page.goto("/admin/crews");
  await page.getByLabel("Crew name").fill(name);
  await page.getByLabel("Class year").fill("2028");
  await page.getByRole("button", { name: "Create crew" }).click();
  const crew = page.getByRole("region", { name });
  await expect(crew).toBeVisible();

  await crew.getByLabel(`Student emails for ${name}`).fill(STUDENT.email);
  await crew.getByRole("button", { name: "Add members" }).click();
  await expect(crew.getByText(STUDENT.email)).toBeVisible();

  await crew.getByRole("button", { name: "Add practice" }).click();
  await crew.getByLabel("Practice spot").fill("Room 803");
  await crew.getByRole("button", { name: "Mon", exact: true }).click();
  await crew.getByLabel("First date").fill("2027-03-01");
  await crew.getByLabel("Last date").fill("2027-03-31");
  await crew.getByRole("button", { name: "Schedule" }).click();
  await expect(crew.getByText("Room 803").first()).toBeVisible();
  await checkA11y("/admin/crews with a crew and practices");

  await crew.getByRole("button", { name: `Remove ${STUDENT.email}` }).click();
  await expect(crew.getByText(STUDENT.email)).toHaveCount(0);
});
