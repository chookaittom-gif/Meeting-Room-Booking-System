import { defineConfig, devices } from "@playwright/test";

// E2E smoke suite: runs the real worker (OpenNext + wrangler dev) against local D1.
// Local D1 is seeded by migrations + tests/e2e/seed.sql (e2e-admin login).
// Port 8900, not wrangler's default 8787: Windows (Hyper-V/WSL) can reserve TCP 8719-8818,
// and Chrome refuses some other ports (ERR_UNSAFE_PORT).
const E2E_ORIGIN = "http://127.0.0.1:8900";
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  workers: 1, // sequential — local D1 state is shared across tests
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: E2E_ORIGIN,
    locale: "th-TH",
  },
  webServer: {
    command: "npm run d1:migrate:local && npm run d1:seed:e2e && npm run preview -- --ip 127.0.0.1 --port 8900",
    url: `${E2E_ORIGIN}/`,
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
