import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, insertUser, TEST_DATABASE_URL, type TestDb } from "../test/db.js";

/** The runtime role must be able to do the app's work, and nothing more. */
describe.skipIf(!TEST_DATABASE_URL)("restricted app role", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
  });
  afterAll(async () => db?.cleanup());

  it("can sign users up and manage their rows", async () => {
    const app = db.app!;
    const user = await insertUser(app);
    await app.query("insert into profiles (id, display_name) values ($1, 'Maya')", [user]);
    await app.query("insert into style_profiles (user_id) values ($1)", [user]);
    await app.query("update style_profiles set questionnaire = '{\"aesthetic\":[\"quiet-luxury\"]}' where user_id = $1", [user]);
    await app.query("insert into clothing_items (user_id, image_path, category) values ($1, 'a.jpg', 'top')", [user]);
    await app.query("delete from clothing_items where user_id = $1", [user]);
    await app.query(`insert into "rateLimit" (key, count, "lastRequest") values ('k', 1, 1)`);
  });

  it("can record pilot events but not read them", async () => {
    const user = await insertUser(db.app!);
    await db.app!.query("insert into events (user_id, name) values ($1, 'outfit_selected')", [user]);
    await expect(db.app!.query("select * from events")).rejects.toThrow(/permission denied/);
    await expect(db.app!.query("select * from metric_onboarding")).rejects.toThrow(/permission denied/);
  });

  it("cannot change the schema", async () => {
    await expect(db.app!.query("create table sneaky (id int)")).rejects.toThrow(/permission denied/);
    await expect(db.app!.query("drop table clothing_items")).rejects.toThrow(/must be owner|permission denied/);
    await expect(db.app!.query("alter table profiles add column x int")).rejects.toThrow(/must be owner|permission denied/);
    await expect(db.app!.query("truncate profiles")).rejects.toThrow(/permission denied/);
  });

  it("cannot read or tamper with migration history", async () => {
    await expect(db.app!.query("select * from schema_migrations")).rejects.toThrow(/permission denied/);
    await expect(db.app!.query("delete from schema_migrations")).rejects.toThrow(/permission denied/);
  });
});
