/**
 * Isolated databases for tests. Each call creates a throwaway schema (and, when asked,
 * a throwaway app role) on TEST_DATABASE_URL, runs the real migrations into it, and
 * drops everything again in cleanup(). Tests never touch the `public` schema or the
 * real `sola_app` role, so they're safe on a shared database.
 *
 * TEST_DATABASE_URL must be a direct connection as a role that can create schemas and
 * roles: the CI Postgres service, or a temporary Neon branch (`npm run test:db:neon`).
 */
import { randomBytes } from "node:crypto";
import pg from "pg";
import { migrate } from "../db/migrate.js";

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

if (!TEST_DATABASE_URL && process.env.CI) {
  throw new Error("TEST_DATABASE_URL must be set in CI: database tests may not be skipped there.");
}

export type TestDb = {
  schema: string;
  /** Owner connection, search_path set to the test schema. */
  owner: pg.Pool;
  /** Connection as the throwaway app role (only if withAppRole). */
  app?: pg.Pool;
  appRole?: string;
  cleanup: () => Promise<void>;
};

const id = () => randomBytes(5).toString("hex");

function withSearchPath(url: string, schema: string, user?: { name: string; password: string }) {
  const u = new URL(url);
  if (user) {
    u.username = user.name;
    u.password = user.password;
  }
  return { connectionString: u.toString(), options: `-c search_path=${schema}`, max: 4 };
}

export async function createTestDb({ withAppRole = false } = {}): Promise<TestDb> {
  if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is not set");
  const schema = `test_${id()}`;
  const appRole = withAppRole ? `sola_app_test_${id()}` : undefined;
  const password = randomBytes(18).toString("base64url");

  const admin = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await admin.connect();
  await admin.query(`create schema ${schema}`);
  if (appRole) {
    const { rows } = await admin.query<{ sql: string }>(
      "select format('create role %I with login noinherit password %L', $1::text, $2::text) as sql",
      [appRole, password],
    );
    await admin.query(rows[0].sql);
  }
  await admin.end();

  const owner = new pg.Pool(withSearchPath(TEST_DATABASE_URL, schema));
  const client = await owner.connect();
  try {
    await migrate(client, { appRole });
  } finally {
    client.release();
  }

  const app = appRole
    ? new pg.Pool(withSearchPath(TEST_DATABASE_URL, schema, { name: appRole, password }))
    : undefined;

  return {
    schema,
    owner,
    app,
    appRole,
    async cleanup() {
      await app?.end();
      await owner.end();
      const c = new pg.Client({ connectionString: TEST_DATABASE_URL });
      await c.connect();
      await c.query(`drop schema if exists ${schema} cascade`);
      if (appRole) {
        await c.query(`drop owned by ${appRole}`).catch(() => {});
        await c.query(`drop role if exists ${appRole}`);
      }
      await c.end();
    },
  };
}

/** Inserts a Better Auth user row directly (sign-up itself arrives with the auth PR). */
export async function insertUser(db: pg.Pool, name = "Maya"): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into "user" (name, email, "emailVerified") values ($1, $2, false) returning id`,
    [name, `${name.toLowerCase()}.${id()}@example.test`],
  );
  return rows[0].id;
}
