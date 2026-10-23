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

test("student crews: a crew member sees the practice on home and checks in", async ({ page, checkA11y }, info) => {
  const name = `Smoke check-in ${info.project.name} ${Date.now()}`;
  await login(page, STAFF);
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
  await crew.getByLabel("Practice spot").fill("Room 804");
  // Shared mock state: a student check-in sticks, and signups may not overlap, so phone and laptop get different days.
  const [day, date] = info.project.name === "phone" ? ["Tue", "2027-03-02"] : ["Wed", "2027-03-03"];
  await crew.getByRole("button", { name: day, exact: true }).click();
  await crew.getByLabel("First date").fill(date);
  await crew.getByLabel("Last date").fill(date);
  await crew.getByRole("button", { name: "Schedule" }).click();
  await expect(crew.getByText("Room 804").first()).toBeVisible();

  await page.context().clearCookies();
  await login(page, STUDENT);
  await page.goto("/");
  const row = page.getByRole("region", { name: "Your crews" }).locator("div.min-h-14", { hasText: name });
  await expect(row).toContainText("Room 804");
  await checkA11y("student home with a crew card");
  await row.getByRole("button", { name: "Check in" }).click();
  await expect(row.getByText("Checked in")).toBeVisible();

  await page.context().clearCookies();
  await login(page, STAFF);
  await page.goto("/admin/crews");
  await page.getByRole("region", { name }).getByRole("button", { name: `Remove ${STUDENT.email}` }).click();
  await expect(page.getByRole("region", { name }).getByText(STUDENT.email)).toHaveCount(0);
});
