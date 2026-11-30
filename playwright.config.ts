import { defineConfig, devices } from "@playwright/test";

try {
  process.loadEnvFile(".env.local");
} catch {
  // No .env.local (for example in CI): authenticated specs skip themselves.
}

const authFile = "tests/e2e/.auth/user.json";
const authedMatch = /\/(today|nutrition|train|recovery|insights|export-api|offline|a11y)\.spec\.ts$/;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "mobile",
      testIgnore: [/auth\.setup\.ts/, authedMatch],
      use: { ...devices["Pixel 7"] },
    },
    {
      name: "desktop",
      testIgnore: [/auth\.setup\.ts/, authedMatch],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile-auth",
      testMatch: authedMatch,
      testIgnore: [/export-api\.spec\.ts/, /offline\.spec\.ts/],
      dependencies: ["setup"],
      use: { ...devices["Pixel 7"], storageState: authFile },
    },
    {
      name: "desktop-auth",
      testMatch: authedMatch,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], storageState: authFile },
    },
  ],
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
  },
});
