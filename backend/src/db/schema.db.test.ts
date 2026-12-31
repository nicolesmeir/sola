import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, insertUser, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { ensureProfile } from "./repos/profiles.js";

describe.skipIf(!TEST_DATABASE_URL)("schema rules", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb();
  });
  afterAll(async () => db?.cleanup());

  it("Better Auth users get UUID ids", async () => {
    expect(await insertUser(db.owner)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejects unknown onboarding steps and clothing categories", async () => {
    const user = await insertUser(db.owner);
    await ensureProfile(db.owner, user, "Maya");
    await expect(db.owner.query("update profiles set onboarding_step = 'skip' where id = $1", [user])).rejects.toThrow(/check/);
    await expect(
      db.owner.query("insert into clothing_items (user_id, image_path, category) values ($1, 'x.jpg', 'hat')", [user]),
    ).rejects.toThrow(/check/);
  });

  it("deleting a user deletes all of their data", async () => {
    const user = await insertUser(db.owner);
    await ensureProfile(db.owner, user, "Maya");
    await db.owner.query("insert into clothing_items (user_id, image_path, category) values ($1, 'a.jpg', 'top')", [user]);
    await db.owner.query("insert into events (user_id, name) values ($1, 'item_uploaded')", [user]);
    await db.owner.query(`delete from "user" where id = $1`, [user]);
    for (const [table, col] of [["profiles", "id"], ["style_profiles", "user_id"], ["clothing_items", "user_id"], ["events", "user_id"]]) {
      const { rowCount } = await db.owner.query(`select 1 from ${table} where ${col} = $1`, [user]);
      expect(rowCount, table).toBe(0);
    }
  });
});
