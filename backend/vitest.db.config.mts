import { defineConfig } from "vitest/config";

/**
 * Database tests against TEST_DATABASE_URL (CI Postgres service, or a temporary
 * Neon branch via `npm run test:db:neon`). Each file uses its own throwaway schema.
 */
export default defineConfig({
  // Every file migrates its own schema under one shared migration lock, so setup can queue
  // behind the other files on a remote database: generous limits.
  test: { include: ["src/**/*.db.test.ts"], environment: "node", testTimeout: 60_000, hookTimeout: 180_000 },
});
