import { defineConfig, devices } from "@playwright/test";

// E2E smoke suite: runs the real worker (OpenNext + wrangler dev) against local D1.
// Local D1 is seeded by migrations + tests/e2e/seed.sql (e2e-admin login).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  workers: 1, // sequential — local D1 state is shared across tests
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:8787",
    locale: "th-TH",
  },
  webServer: {
    command: "npm run d1:migrate:local && npm run d1:seed:e2e && npm run preview",
    url: "http://127.0.0.1:8787/",
    reuseExistingServer: true,
    timeout: 300_000,
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
