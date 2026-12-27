import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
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
