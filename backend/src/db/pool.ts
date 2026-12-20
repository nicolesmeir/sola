import pg from "pg";

/** Anything that can run a parameterized query: the pool, a pool client, or a test client. */
export type Db = Pick<pg.Pool, "query">;

let pool: pg.Pool | undefined;

/**
 * Shared connection pool for request handling. DATABASE_URL is the Neon **pooled**
 * connection as the restricted `sola_app` role, never the owner.
 */
export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set (see backend/.env.example).");
    pool = new pg.Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000 });
  }
  return pool;
}
