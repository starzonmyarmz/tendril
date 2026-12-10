import { defineConfig, devices } from "@playwright/test";

declare const process: { env: Record<string, string | undefined> };

const ci = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 2 : 0,
  reporter: ci ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:1420",
    trace: "on-first-retry",
    storageState: {
      cookies: [],
      origins: [{ origin: "http://localhost:1420", localStorage: [{ name: "tendril.welcomed", value: "1" }] }],
    },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:1420",
    reuseExistingServer: !ci,
    timeout: 120_000,
  },
});
