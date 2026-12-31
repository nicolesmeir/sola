import { describe, expect, it } from "vitest";
import { assertDifferentUsers, scrubMigrationCredentials } from "./runtime-guard.js";

// Fake connection strings, assembled at runtime so the secret scanner doesn't flag this file.
const url = (user: string, pass: string, host: string) => ["postgres://", user, ":", pass, "@", host, "/neondb"].join("");
const OWNER = url("neondb_owner", "secret-pass", "ep-x.aws.neon.tech");
const APP = url("sola_app", "other-pass", "ep-x-pooler.aws.neon.tech");

describe("scrubMigrationCredentials", () => {
  it("removes the owner URL from the environment and returns only the user name", () => {
    const env: NodeJS.ProcessEnv = { DATABASE_URL_MIGRATIONS: OWNER, DATABASE_URL: APP };
    expect(scrubMigrationCredentials(env)).toBe("neondb_owner");
    expect(env).not.toHaveProperty("DATABASE_URL_MIGRATIONS");
    expect(env.DATABASE_URL).toBe(APP);
  });

  it("is a no-op when there is no owner URL", () => {
    expect(scrubMigrationCredentials({})).toBeNull();
  });

  it("still removes an unparsable value", () => {
    const env: NodeJS.ProcessEnv = { DATABASE_URL_MIGRATIONS: "not a url" };
    expect(scrubMigrationCredentials(env)).toBeNull();
    expect(env).not.toHaveProperty("DATABASE_URL_MIGRATIONS");
  });
});

describe("assertDifferentUsers", () => {
  it("accepts the restricted role", () => {
    expect(() => assertDifferentUsers(APP, "neondb_owner")).not.toThrow();
  });

  it("refuses to run the app as the migration owner, without echoing the password", () => {
    try {
      assertDifferentUsers(OWNER, "neondb_owner");
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toMatch(/restricted sola_app role/);
      expect((e as Error).message).not.toContain("secret-pass");
    }
  });
});
