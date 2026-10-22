import { expect, login, STAFF, test } from "./fixtures";

// Mock state is shared by the phone and laptop projects: the CSV keeps the
// whole fake demo roster (so nobody is deactivated) and uses fresh IDs per run.

test("staff uploads a roster CSV, previews it, then confirms", async ({ page }) => {
  await login(page, STAFF);
  await page.goto("/admin/settings?tab=roster");

  const n = Date.now() % 1_000_000;
  const demo = [
    ["atran12", "Alex", "Tran", 900001, 12], ["blee34", "Bailey", "Lee", 900002, 11],
    ["cnguyen56", "Casey", "Nguyen", 900003, 12], ["dpatel78", "Devan", "Patel", 900004, 10],
    ["egarcia90", "Elena", "Garcia", 900005, 11], ["fkim11", "Felix", "Kim", 900006, 9],
    ["gsingh22", "Gia", "Singh", 900007, 9], ["hchavez33", "Hugo", "Chavez-Reyes", 900008, 9],
  ];
  const lines = demo.map(([e, f, l, id, g]) => `"${l}",${f},${g},${e}@students.esuhsd.org,${id},x`);
  lines.push(`"Fresh, Jr.",Newa,10,newa${n}@students.esuhsd.org,${100000 + n},x`);
  lines.push(`Bad,Row,10,not-an-email,${200000 + n},x`);
  const csv = "﻿Last,First,Grade,Email,Student ID,Extra\r\n" + lines.join("\r\n") + "\r\n";

  await page.getByLabel("Roster CSV").setInputFiles({ name: "roster.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByText(/\d+ new, \d+ changed, 1 bad rows/)).toBeVisible();
  await expect(page.getByText(/Line \d+:/)).toBeVisible();

  await page.getByRole("button", { name: "Confirm import" }).click();
  await expect(page.getByText("Roster imported.")).toBeVisible();
});
