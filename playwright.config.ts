import { defineConfig, devices } from "@playwright/test";

/**
 * E2E regression suite for the whole app (frontend + backend).
 *
 * Default: runs against local production builds, frontend on :3100 and backend on :4100.
 * Build both first with `npm run build`.
 * Deployed: set E2E_BASE_URL to the Railway **dev** frontend URL (never production with
 * real users). Backend specs then need E2E_BACKEND_URL, since the backend is private.
 */
const FRONTEND_PORT = 3100;
const BACKEND_PORT = 4100;
const deployed = Boolean(process.env.E2E_BASE_URL);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${FRONTEND_PORT}`;
process.env.E2E_BACKEND_URL ??= deployed ? "" : `http://localhost:${BACKEND_PORT}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    // Most SOLA use is on a phone in the morning, so every spec also runs on a mobile viewport.
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: deployed
    ? undefined
    : [
        {
          command: `npm run start -w frontend -- -p ${FRONTEND_PORT}`,
          url: baseURL,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
        {
          command: "npm run start -w backend",
          env: { PORT: String(BACKEND_PORT) },
          url: `http://localhost:${BACKEND_PORT}/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 30_000,
        },
      ],
});
