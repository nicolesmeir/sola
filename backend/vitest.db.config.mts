import { defineConfig } from "vitest/config";

/**
 * Database tests against TEST_DATABASE_URL (CI Postgres service, or a temporary
 * Neon branch via `npm run test:db:neon`). Each file uses its own throwaway schema.
 */
export default defineConfig({
  test: { include: ["src/**/*.db.test.ts"], environment: "node", testTimeout: 30_000, hookTimeout: 60_000 },
});
