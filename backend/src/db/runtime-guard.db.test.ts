import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { assertRestrictedRole } from "./runtime-guard.js";

describe.skipIf(!TEST_DATABASE_URL)("assertRestrictedRole", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
  });
  afterAll(async () => db?.cleanup());

  it("accepts the restricted app role", async () => {
    await expect(assertRestrictedRole(db.app!)).resolves.toBeUndefined();
  });

  it("refuses the schema owner", async () => {
    await expect(assertRestrictedRole(db.owner)).rejects.toThrow(/Refusing to start/);
  });
});
