import { defineConfig } from "vitest/config";

/** Unit tests: no database needed. Database tests (*.db.test.ts) use vitest.db.config.mts. */
export default defineConfig({
  test: { include: ["src/**/*.test.ts"], exclude: ["src/**/*.db.test.ts"], environment: "node" },
});
