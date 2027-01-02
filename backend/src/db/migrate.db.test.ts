import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { migrate, MIGRATIONS_DIR } from "./migrate.js";

/** Every real migration, in order (new ones are picked up automatically). */
const migrationFiles = async () => (await readdir(MIGRATIONS_DIR)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();

describe.skipIf(!TEST_DATABASE_URL)("migrations", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb();
  });
  afterAll(async () => db?.cleanup());

  it("apply cleanly to an empty schema and create every table", async () => {
    const { rows } = await db.owner.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = $1 order by 1",
      [db.schema],
    );
    expect(rows.map((r) => r.table_name)).toEqual([
      "account",
      "ai_analysis_locks",
      "ai_spend",
      "ai_usage_daily",
      "chat_messages",
      "clothing_items",
      "events",
      "metric_onboarding",
      "metric_outfit_generation",
      "metric_weekly_selection_days",
      "outfit_requests",
      "outfits",
      "profiles",
      "rateLimit",
      "schema_migrations",
      "session",
      "style_profiles",
      "user",
      "verification",
    ]);
  });

  // migrate() waits for the database-wide migration lock, which the other DB test files
  // hold while they migrate their own schemas in parallel: allow for that queue.
  it("are recorded and not re-applied on the next run", { timeout: 120_000 }, async () => {
    const client = await db.owner.connect();
    try {
      const second = await migrate(client);
      expect(second.applied).toEqual([]);
      expect(second.alreadyApplied).toEqual(await migrationFiles());
    } finally {
      client.release();
    }
  });

  it("refuse to run when an applied migration was edited", async () => {
    const dir = await mkdtemp(join(tmpdir(), "sola-migrations-"));
    for (const f of await migrationFiles()) {
      const sql = await readFile(new URL(f, MIGRATIONS_DIR), "utf8");
      await writeFile(join(dir, f), f === "0002_app_schema.sql" ? `${sql}\n-- edited` : sql);
    }
    const client = await db.owner.connect();
    try {
      await expect(migrate(client, { dir: pathToFileURL(`${dir}/`) })).rejects.toThrow(/0002_app_schema.sql was edited/);
    } finally {
      client.release();
    }
  });

  it("roll back a failing migration completely", async () => {
    const dir = await mkdtemp(join(tmpdir(), "sola-migrations-"));
    for (const f of await migrationFiles()) {
      await writeFile(join(dir, f), await readFile(new URL(f, MIGRATIONS_DIR), "utf8"));
    }
    await writeFile(join(dir, "9999_broken.sql"), "create table half_done (id int); select * from no_such_table;");
    const client = await db.owner.connect();
    try {
      await expect(migrate(client, { dir: pathToFileURL(`${dir}/`) })).rejects.toThrow(/9999_broken.sql failed/);
      const { rowCount } = await client.query("select 1 from information_schema.tables where table_schema = $1 and table_name = 'half_done'", [db.schema]);
      expect(rowCount).toBe(0);
      const { rows } = await client.query("select name from schema_migrations where name = '9999_broken.sql'");
      expect(rows).toEqual([]);
    } finally {
      client.release();
    }
  });
});

/**
 * 0009 on a wardrobe that already has pieces: an isolated schema is migrated up to 0008 only,
 * gets one piece of every earlier type (plus an untyped one), then the real 0009 runs.
 */
describe.skipIf(!TEST_DATABASE_URL)("0009_outerwear_types on an existing wardrobe", () => {
  const schema = `test_${randomBytes(5).toString("hex")}`;
  const OLD_TYPES = ["top", "bottom", "dress", "outerwear", "shoes", "bag", "accessory", "scarf", null];
  let pool: pg.Pool;
  const admin = async (sql: string) => {
    const c = new pg.Client({ connectionString: TEST_DATABASE_URL });
    await c.connect();
    try {
      await c.query(sql);
    } finally {
      await c.end();
    }
  };

  beforeAll(async () => {
    await admin(`create schema ${schema}`);
    pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, options: `-c search_path=${schema}`, max: 2 });
  });
  afterAll(async () => {
    await pool?.end();
    await admin(`drop schema if exists ${schema} cascade`);
  });

  it("keeps every existing piece exactly as it was, then allows trench_coat, blazer and jacket", { timeout: 120_000 }, async () => {
    const all = await migrationFiles();
    expect(all.filter((f) => f.startsWith("0009_"))).toEqual(["0009_outerwear_types.sql"]); // one 0009, not two
    const upTo8 = await mkdtemp(join(tmpdir(), "sola-migrations-"));
    for (const f of all.filter((f) => f < "0009")) await writeFile(join(upTo8, f), await readFile(new URL(f, MIGRATIONS_DIR), "utf8"));

    const client = await pool.connect();
    try {
      await migrate(client, { dir: pathToFileURL(`${upTo8}/`) });
      const { rows: users } = await client.query<{ id: string }>(
        `insert into "user" (name, email, "emailVerified") values ('Maya', $1, false) returning id`,
        [`maya.${randomBytes(4).toString("hex")}@example.test`],
      );
      const user = users[0].id;
      for (const [i, category] of OLD_TYPES.entries()) {
        await client.query(
          "insert into clothing_items (user_id, image_path, name, category, colors, user_corrected) values ($1, $2, $3, $4, $5, $6)",
          [user, `wardrobe/${user}/${i}.jpg`, category === "outerwear" ? "Camel trench coat" : `Piece ${i}`, category, ["camel"], i % 2 === 0],
        );
      }
      // Before 0009 the new types don't exist yet.
      await expect(client.query("update clothing_items set category = 'blazer' where category = 'top'")).rejects.toThrow(/clothing_items_category_check/);
      const snapshot = "select id, user_id, image_path, name, category, colors, user_corrected, ai_tagged, created_at from clothing_items order by image_path";
      const before = (await client.query(snapshot)).rows;

      const result = await migrate(client);
      expect(result.applied[0]).toBe("0009_outerwear_types.sql"); // then any later migrations

      // Every row, every column, unchanged: a trench coat saved as outerwear stays outerwear.
      expect((await client.query(snapshot)).rows).toEqual(before);
      expect(before.map((r) => r.category)).toEqual(OLD_TYPES);

      const first = "update clothing_items set category = $1 where image_path like '%/0.jpg'";
      for (const type of ["trench_coat", "blazer", "jacket", ...OLD_TYPES]) await client.query(first, [type]);
      for (const bad of ["trench", "coat", "blazers", "Jacket", "scarves"]) {
        await expect(client.query(first, [bad]), bad).rejects.toThrow(/clothing_items_category_check/);
      }
    } finally {
      client.release();
    }
  });
});

/**
 * 0010 on a wardrobe that already has pieces: migrated up to 0009 only, given pieces that have
 * no photo hash (two with the same photo key, as in old data), then the real 0010 runs.
 */
describe.skipIf(!TEST_DATABASE_URL)("0010_wardrobe_photo_hash on an existing wardrobe", () => {
  const schema = `test_${randomBytes(5).toString("hex")}`;
  let pool: pg.Pool;
  const admin = async (sql: string) => {
    const c = new pg.Client({ connectionString: TEST_DATABASE_URL });
    await c.connect();
    try {
      await c.query(sql);
    } finally {
      await c.end();
    }
  };

  beforeAll(async () => {
    await admin(`create schema ${schema}`);
    pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, options: `-c search_path=${schema}`, max: 2 });
  });
  afterAll(async () => {
    await pool?.end();
    await admin(`drop schema if exists ${schema} cascade`);
  });

  it("keeps every existing piece (no hash, never blocked), then allows one photo per student", { timeout: 120_000 }, async () => {
    const all = await migrationFiles();
    expect(all.filter((f) => f.startsWith("0010_"))).toEqual(["0010_wardrobe_photo_hash.sql"]);
    const upTo9 = await mkdtemp(join(tmpdir(), "sola-migrations-"));
    for (const f of all.filter((f) => f < "0010")) await writeFile(join(upTo9, f), await readFile(new URL(f, MIGRATIONS_DIR), "utf8"));

    const client = await pool.connect();
    try {
      await migrate(client, { dir: pathToFileURL(`${upTo9}/`) });
      const newUser = async (name: string) =>
        (await client.query<{ id: string }>(`insert into "user" (name, email, "emailVerified") values ($1, $2, false) returning id`, [name, `${name.toLowerCase()}.${randomBytes(4).toString("hex")}@example.test`])).rows[0].id;
      const maya = await newUser("Maya");
      const noa = await newUser("Noa");
      const piece = (user: string, key: string, sha?: string) =>
        client.query(
          `insert into clothing_items (user_id, image_path, name, category, colors${sha ? ", photo_sha256" : ""}) values ($1, $2, 'Tee', 'top', '{cream}'${sha ? ", $3" : ""})`,
          sha ? [user, key, sha] : [user, key],
        );
      for (const i of [0, 1, 2]) await piece(maya, `wardrobe/${maya}/${i}.jpg`);
      const snapshot = "select id, user_id, image_path, name, category, colors, user_corrected, ai_tagged, created_at from clothing_items order by image_path";
      const before = (await client.query(snapshot)).rows;

      const result = await migrate(client);
      expect(result.applied).toEqual(["0010_wardrobe_photo_hash.sql"]);

      // Existing pieces: unchanged, no hash, and more of them can still be added without one.
      expect((await client.query(snapshot)).rows).toEqual(before);
      expect((await client.query("select count(*)::int as n from clothing_items where photo_sha256 is null")).rows[0].n).toBe(3);
      await piece(maya, `wardrobe/${maya}/3.jpg`);

      // New pieces: one photo per student; another student may have the same one.
      const sha = "a".repeat(64);
      await piece(maya, `wardrobe/${maya}/4.jpg`, sha);
      await expect(piece(maya, `wardrobe/${maya}/5.jpg`, sha)).rejects.toThrow(/clothing_items_user_photo_sha256_key/);
      await piece(noa, `wardrobe/${noa}/0.jpg`, sha);
      // Only real SHA-256 hex is stored.
      await expect(piece(noa, `wardrobe/${noa}/1.jpg`, "not-a-hash")).rejects.toThrow(/clothing_items_photo_sha256_check/);
    } finally {
      client.release();
    }
  });
});
