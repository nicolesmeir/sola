import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import type { ClientBase } from "pg";

/** Both resolve the same from src/db (tsx) and dist/db (built). */
export const MIGRATIONS_DIR = new URL("../../db/migrations/", import.meta.url);
export const GRANTS_FILE = new URL("../../db/grants.sql", import.meta.url);

/** Arbitrary constant, so two deploys can't migrate at the same time. */
const LOCK_KEY = 7_270_001;
const FILE_PATTERN = /^\d{4}_[a-z0-9_]+\.sql$/;

export type MigrateOptions = {
  dir?: URL;
  grantsFile?: URL;
  /** Runtime role that db/grants.sql grants rights to. Tests use a throwaway role. */
  appRole?: string;
};

export type MigrateResult = { applied: string[]; alreadyApplied: string[] };

const checksum = (sql: string) => createHash("sha256").update(sql).digest("hex");

/**
 * Applies pending SQL migrations in filename order, each in its own transaction,
 * then re-applies the role grants. Must run on a direct (unpooled) connection as the
 * schema owner, because it uses a session-level advisory lock.
 *
 * It refuses to continue if an applied migration file was edited or deleted, or if a new
 * file sorts before one that is already applied. Migrations are append-only.
 */
export async function migrate(client: ClientBase, options: MigrateOptions = {}): Promise<MigrateResult> {
  const dir = options.dir ?? MIGRATIONS_DIR;
  const grantsFile = options.grantsFile ?? GRANTS_FILE;

  await client.query("select pg_advisory_lock($1)", [LOCK_KEY]);
  try {
    await client.query(`
      create table if not exists schema_migrations (
        name text primary key,
        checksum text not null,
        applied_at timestamptz not null default now()
      )`);

    const files = (await readdir(dir)).filter((f) => FILE_PATTERN.test(f)).sort();
    const { rows } = await client.query<{ name: string; checksum: string }>(
      "select name, checksum from schema_migrations order by name",
    );
    const applied = new Map(rows.map((r) => [r.name, r.checksum]));

    for (const [name, sum] of applied) {
      if (!files.includes(name)) throw new Error(`Applied migration ${name} is missing from ${dir.pathname}`);
      const current = checksum(await readFile(new URL(name, dir), "utf8"));
      if (current !== sum) throw new Error(`Applied migration ${name} was edited. Add a new migration instead.`);
    }

    const pending = files.filter((f) => !applied.has(f));
    const latestApplied = [...applied.keys()].at(-1);
    const outOfOrder = latestApplied ? pending.find((f) => f < latestApplied) : undefined;
    if (outOfOrder) throw new Error(`Migration ${outOfOrder} sorts before already-applied ${latestApplied}`);

    for (const name of pending) {
      const sql = await readFile(new URL(name, dir), "utf8");
      try {
        await client.query("begin");
        await client.query(sql);
        await client.query("insert into schema_migrations (name, checksum) values ($1, $2)", [name, checksum(sql)]);
        await client.query("commit");
      } catch (err) {
        await client.query("rollback");
        throw new Error(`Migration ${name} failed: ${(err as Error).message}`, { cause: err });
      }
    }

    await client.query("select set_config('sola.app_role', $1, false)", [options.appRole ?? "sola_app"]);
    await client.query(await readFile(grantsFile, "utf8"));

    return { applied: pending, alreadyApplied: [...applied.keys()] };
  } finally {
    await client.query("select pg_advisory_unlock($1)", [LOCK_KEY]);
  }
}
