import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const ok = {
  DATABASE_URL: "postgres://u:p@h/db",
  BETTER_AUTH_SECRET: "s".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
};

describe("loadConfig", () => {
  it("accepts a complete config and defaults the port", () => {
    expect(loadConfig(ok)).toMatchObject({ PORT: 4000, BETTER_AUTH_URL: "http://localhost:3000" });
  });

  it("rejects a short secret without echoing it", () => {
    try {
      loadConfig({ ...ok, BETTER_AUTH_SECRET: "tooshort-secret-value" });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toMatch(/BETTER_AUTH_SECRET/);
      expect((e as Error).message).not.toContain("tooshort-secret-value");
    }
  });

  it("rejects a missing database URL", () => {
    expect(() => loadConfig({ ...ok, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });
});
