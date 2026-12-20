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

  it("refuses a role that could switch to the table owner (even with NOINHERIT)", async () => {
    // A throwaway role that owns a table in the test schema (Neon won't let the owner
    // grant its own role, so the test makes its own owner).
    const tableOwner = `${db.appRole}_owner`;
    const c = await db.owner.connect();
    try {
      await c.query(`create role ${tableOwner} nologin`);
      await c.query(`grant ${tableOwner} to current_user with set true`);
      await c.query(`grant create, usage on schema ${db.schema} to ${tableOwner}`);
      await c.query(`set role ${tableOwner}`);
      await c.query(`create table ${db.schema}.owned_elsewhere (id int)`);
      await c.query("reset role");
      await c.query(`grant ${tableOwner} to ${db.appRole}`);

      await expect(assertRestrictedRole(db.app!)).rejects.toThrow(/switch to a table owner role/);

      await c.query(`revoke ${tableOwner} from ${db.appRole}`);
      await expect(assertRestrictedRole(db.app!)).resolves.toBeUndefined();
    } finally {
      await c.query("reset role");
      await c.query(`drop table if exists ${db.schema}.owned_elsewhere`);
      await c.query(`revoke create, usage on schema ${db.schema} from ${tableOwner}`).catch(() => {});
      await c.query(`drop role if exists ${tableOwner}`);
      c.release();
    }
  });
});
