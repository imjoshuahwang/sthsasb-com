import type { Page } from "@playwright/test";
import { signCheckinToken } from "../src/lib/data/core/checkin-token";
import { expect, login, STAFF, test } from "./fixtures";

// One phone, one check-in (#186). The mock seeds a live shift and two signed-up students per
// project (SMOKE_LIVE_CHECKIN in playwright.config.ts), so the phone and laptop runs are independent.
// The signing secret is the AUTH_SECRET the config gives the server.
const SECRET = "smoke-only-secret-not-real-0123456789abcd";
const SEEDED_PASSWORD = "smoke-student-pass";
const PAIRS: Record<string, { a: { email: string; name: string }; b: { email: string; name: string } }> = {
  phone: {
    a: { email: "blee34@students.esuhsd.org", name: "Bailey Lee" },
    b: { email: "cnguyen56@students.esuhsd.org", name: "Casey Nguyen" },
  },
  laptop: {
    a: { email: "dpatel78@students.esuhsd.org", name: "Devan Patel" },
    b: { email: "egarcia90@students.esuhsd.org", name: "Elena Garcia" },
  },
};

/** Same browser, new person: drop the session cookie, keep gz_device. */
async function switchTo(page: Page, who: { email: string; password?: string }) {
  await page.context().clearCookies({ name: "asb_session" });
  await login(page, { email: who.email, password: who.password ?? SEEDED_PASSWORD });
}

async function tapCheckIn(page: Page, opportunityId: string) {
  const token = signCheckinToken({ secret: SECRET, opportunityId, nowMs: Date.now() });
  await page.goto(`/checkin/${opportunityId}?t=${token}`);
  await page.getByRole("button", { name: "Check in" }).click();
}

test("one phone cannot check in two students; staff clearing the phone lets the second in", async ({ page }, testInfo) => {
  const pair = PAIRS[testInfo.project.name];
  const title = `Smoke check-in ${testInfo.project.name}`;

  // Staff find the live shift's id from the signups picker's own URL after choosing it.
  await login(page, STAFF);
  await page.goto("/admin/signups");
  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: new RegExp(title) }).click();
  await page.waitForURL(/opportunityId=/);
  const opportunityId = new URL(page.url()).searchParams.get("opportunityId")!;

  // (a) Student A checks in; student B, same browser (same gz_device cookie), is refused.
  await switchTo(page, pair.a);
  await tapCheckIn(page, opportunityId);
  await expect(page.locator("main").getByRole("status")).toHaveText("You are checked in.");
  const device = (await page.context().cookies()).find((c) => c.name === "gz_device");
  expect(device?.httpOnly, "device cookie is httpOnly").toBe(true);

  await switchTo(page, pair.b);
  await tapCheckIn(page, opportunityId);
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    "This phone already checked in someone else for this shift. Ask your ASB advisor.",
  );

  // (b) Staff clear A's phone with a reason; B's retry now goes through.
  await switchTo(page, STAFF);
  await page.goto(`/admin/signups?opportunityId=${opportunityId}`);
  const row = page.locator("li").filter({ hasText: pair.a.email }).filter({ visible: true }).first();
  await row.getByRole("button", { name: "Clear phone" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Clear phone" });
  await expect(confirm, "a reason is required").toBeDisabled();
  await dialog.getByLabel("Reason").fill("Shared phone, friend scanned for her");
  await confirm.click();
  await expect(dialog.getByText(`Phone cleared for ${pair.a.name}.`)).toBeVisible();

  await switchTo(page, pair.b);
  await tapCheckIn(page, opportunityId);
  await expect(page.locator("main").getByRole("status")).toHaveText("You are checked in.");
});
