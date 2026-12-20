import pg from "pg";
import { safeErrorSummary } from "../log.js";

/** Anything that can run a parameterized query: the pool, a pool client, or a test client. */
export type Db = Pick<pg.Pool, "query">;

let pool: pg.Pool | undefined;

/**
 * An idle pooled connection can break at any time: Neon closes idle connections, its
 * compute suspends, or the network drops. pg reports that as an 'error' event on the
 * pool, and with no listener Node crashes the whole process. This handler logs one short
 * line (never the client object, which carries connection details). pg has already
 * removed the broken client, and the next query opens a fresh connection.
 */
export function attachPoolErrorHandler(p: pg.Pool, log: (msg: string) => void = console.error) {
  p.on("error", (err) => {
    log(`[db] idle connection error, connection discarded: ${safeErrorSummary(err)}`);
  });
  return p;
}

/**
 * Shared connection pool for request handling. DATABASE_URL is the Neon **pooled**
 * connection as the restricted `sola_app` role, never the owner.
 */
export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set (see backend/.env.example).");
    pool = attachPoolErrorHandler(
      new pg.Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 }),
    );
  }
  return pool;
}
