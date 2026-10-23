import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";

export const STUDENT = { email: "atran12@students.esuhsd.org", password: "smoke-student-pass" };
export const STAFF = { email: "phamma@esuhsd.org", password: "smoke-staff-pass" };

type Fixtures = {
  /** Auto fixture: fails the test on any console error, page error or hydration warning. */
  problems: string[];
  /** Runs axe and fails on serious/critical violations. */
  checkA11y: (label: string) => Promise<void>;
};

export const test = base.extend<Fixtures>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("console", (m) => {
        const t = m.text();
        if (m.type() === "error" || /hydrat/i.test(t)) problems.push(`console.${m.type()}: ${t.slice(0, 300)}`);
      });
      page.on("pageerror", (e) => problems.push(`pageerror: ${e.message.slice(0, 300)}`));
      await use(problems);
      expect(problems, "console errors / hydration warnings").toEqual([]);
    },
    { auto: true },
  ],
  checkA11y: async ({ page }, provide) => {
    await provide(async (label) => {
      // Let enter animations finish: axe samples mid-fade colours otherwise. A toast mounts a
      // frame after it renders and then fades in, so wait for any toast to be mounted first.
      await expect(page.locator("[data-sonner-toast]:not([data-mounted='true'])")).toHaveCount(0);
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
      const { violations } = await new AxeBuilder({ page }).analyze();
      const bad = violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      expect(bad, `axe serious/critical on ${label}`).toEqual([]);
    });
  },
});

export { expect };

export async function login(page: Page, who: { email: string; password: string }) {
  await page.goto("/login");
  await page.fill("#signin-email", who.email);
  await page.fill("#signin-password", who.password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20_000 });
}
