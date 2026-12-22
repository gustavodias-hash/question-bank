import { defineConfig, devices } from "@playwright/test";
import { SESSION_FILE } from "./tests/browser/support/session";

const PORT = 4173;
const baseURL = `http://127.0.0.1:${PORT}`;

/**
 * Real-browser tests of the built Site, in the demo only: everything runs in the browser, and
 * nothing here talks to production. Always headless. `npm run test:browser` builds first.
 */
export default defineConfig({
  testDir: "./tests/browser",
  outputDir: "./test-results",
  fullyParallel: true,
  workers: 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    headless: true,
    locale: "en-US",
    timezoneId: "UTC",
    trace: "on-first-retry",
    contextOptions: { reducedMotion: "reduce" },
  },
  projects: [
    // One sign-in per run: the demo accepts 5 per minute per IP, and the limit stays on here too.
    { name: "setup", testMatch: "session.setup.ts" },
    { name: "chromium", dependencies: ["setup"], use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, storageState: SESSION_FILE } },
  ],
  webServer: {
    command: `npm start -- --port ${PORT}`,
    url: `${baseURL}/auth/login`,
    // Never a server that was already there: it could be an older build.
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
