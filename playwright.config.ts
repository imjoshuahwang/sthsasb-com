import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: "./smoke",
  outputDir: "./test-results",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, timezoneId: "America/Los_Angeles" },
  projects: [
    { name: "phone", use: { browserName: "chromium", viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } },
    { name: "laptop", use: { browserName: "chromium", viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: !!process.env.SMOKE_REUSE_SERVER,
    timeout: 300_000,
    // Fake throwaway values for the mock backend only.
    env: {
      DATA_BACKEND: "mock",
      AUTH_SECRET: "smoke-only-secret-not-real-0123456789abcd",
      MOCK_STAFF_PASSWORD: "smoke-staff-pass",
      MOCK_STUDENT_PASSWORD: "smoke-student-pass",
      RESET_CODE_PEPPER: "smoke-only-reset-pepper-0123456789abcdef0123",
      ADMIN_EMAILS: "phamma@esuhsd.org",
      SMOKE_FORCE_ERROR: "1",
      SMOKE_LIVE_CHECKIN: "1",
    },
  },
});
