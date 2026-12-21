import { defineConfig, devices } from "@playwright/test";

/**
 * E2E regression suite for the whole app (frontend + backend).
 *
 * Default: runs against local production builds **over HTTPS**, like Railway:
 * browser → https://localhost:3443 (scripts/https-proxy.mjs, self-signed, test-only)
 *         → frontend http://localhost:3100 → backend http://localhost:4100.
 * HTTPS makes browsers enforce real `__Secure-` cookie rules, so cookie bugs that only
 * show up in production fail here too. Build both first with `npm run build`.
 * The backend needs a migrated database: locally backend/.env (Neon `dev` branch), in CI
 * a throwaway Postgres service.
 * Deployed: set E2E_BASE_URL to the Railway **dev** frontend URL (never production with
 * real users). Backend specs then need E2E_BACKEND_URL, since the backend is private.
 */
const HTTPS_PORT = 3443;
const FRONTEND_PORT = 3100;
const BACKEND_PORT = 4100;
const deployed = Boolean(process.env.E2E_BASE_URL);
const baseURL = process.env.E2E_BASE_URL ?? `https://localhost:${HTTPS_PORT}`;
process.env.E2E_BACKEND_URL ??= deployed ? "" : `http://localhost:${BACKEND_PORT}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // Locally, the single-process TLS proxy and the remote Neon database are the bottleneck:
  // with the upload-heavy wardrobe specs, more workers made stylesheet requests stall.
  workers: process.env.CI ? undefined : 3,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  // The local proxy uses a throwaway self-signed certificate.
  use: { baseURL, trace: "retain-on-failure", ignoreHTTPSErrors: !deployed },
  // Auth flows hit the real database (password hashing + several round trips), which is
  // slower than static pages, especially from a laptop to Neon.
  expect: { timeout: 15_000 },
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
          env: { BACKEND_URL: `http://localhost:${BACKEND_PORT}` },
          url: `http://localhost:${FRONTEND_PORT}`,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
        {
          command: `node scripts/https-proxy.mjs ${HTTPS_PORT} ${FRONTEND_PORT}`,
          url: baseURL,
          ignoreHTTPSErrors: true,
          reuseExistingServer: !process.env.CI,
          timeout: 30_000,
        },
        {
          // Database + secret come from backend/.env locally (Neon `dev` branch, never
          // production) or from the CI job. Auth trusts the HTTPS origin, so it issues
          // `__Secure-` cookies exactly as in deployment.
          command: "npm run start -w backend",
          // Fake AI, in-memory photos and fake weather: E2E never calls the paid API, the bucket or
          // Open-Meteo, even
          // if backend/.env holds real keys (the backend refuses these flags when deployed).
          // Fake analyses still reserve daily slots in the shared database (locally the Neon
          // `dev` branch, under separate test: counters), so E2E gets the maximum global limits.
          // The limits themselves are tested in backend/src/routes/inspiration.db.test.ts.
          env: {
            PORT: String(BACKEND_PORT),
            BETTER_AUTH_URL: baseURL,
            AI_FAKE: "1",
            STORAGE_FAKE: "1",
            WEATHER_FAKE: "1",
            AI_GLOBAL_DAILY_LIMIT: "500",
            AI_TAG_GLOBAL_DAILY_LIMIT: "5000",
            AI_OUTFIT_GLOBAL_DAILY_LIMIT: "1000",
          },
          url: `http://localhost:${BACKEND_PORT}/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 30_000,
        },
      ],
});
