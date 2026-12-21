/**
 * Spending safeguards for Claude calls (approved plan, PR C):
 * - a per-student and a global daily limit, reserved atomically before each call;
 * - one analysis at a time per student.
 * Days are UTC. Every function takes the user id from the verified session.
 */
import type pg from "pg";
import type { Db } from "../pool.js";

export type TxDb = Pick<pg.Pool, "query" | "connect">;

const TODAY = "(now() at time zone 'utc')::date";
const userScope = (userId: string) => `user:${userId}`;

const RESERVE = `
  insert into ai_usage_daily (scope, day, count)
  select $1, ${TODAY}, 1 where $2::int > 0  -- a limit of 0 allows nothing, even on the first call
  on conflict (scope, day) do update set count = ai_usage_daily.count + 1
    where ai_usage_daily.count < $2
  returning day::text`;

export type Reservation = { ok: true; day: string } | { ok: false; limit: "user" | "global" };

/**
 * Takes one analysis slot for the student and one from the global budget, or neither.
 * Concurrent calls can't overshoot: each counter row is locked by the upsert, and the
 * whole reservation commits or rolls back as one transaction.
 */
export async function reserveAnalysis(
  db: TxDb,
  userId: string,
  limits: { user: number; global: number },
): Promise<Reservation> {
  const client = await db.connect();
  try {
    await client.query("begin");
    const u = await client.query<{ day: string }>(RESERVE, [userScope(userId), limits.user]);
    if (u.rowCount !== 1) {
      await client.query("rollback");
      return { ok: false, limit: "user" };
    }
    const g = await client.query<{ day: string }>(RESERVE, ["global", limits.global]);
    if (g.rowCount !== 1) {
      await client.query("rollback");
      return { ok: false, limit: "global" };
    }
    await client.query("commit");
    return { ok: true, day: u.rows[0].day };
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Gives a reserved slot back after a technical failure (never after a real answer). */
export async function refundAnalysis(db: Db, userId: string, day: string): Promise<void> {
  await db.query(
    "update ai_usage_daily set count = count - 1 where day = $2::date and scope = any($1::text[]) and count > 0",
    [[userScope(userId), "global"], day],
  );
}

export async function analysesUsedToday(db: Db, userId: string): Promise<number> {
  const { rows } = await db.query<{ count: number }>(
    `select count from ai_usage_daily where scope = $1 and day = ${TODAY}`,
    [userScope(userId)],
  );
  return rows[0]?.count ?? 0;
}

/** A lock older than this is from a crashed request and may be taken over. */
const STALE_LOCK = "5 minutes";

/**
 * Starts the student's one running analysis. Returns a token for releaseAnalysisLock,
 * or null if an analysis is already running.
 */
export async function acquireAnalysisLock(db: Db, userId: string): Promise<string | null> {
  const { rows } = await db.query<{ token: string }>(
    `insert into ai_analysis_locks (user_id, started_at) values ($1, clock_timestamp())
     on conflict (user_id) do update set started_at = clock_timestamp()
       where ai_analysis_locks.started_at < now() - interval '${STALE_LOCK}'
     returning started_at::text as token`,
    [userId],
  );
  return rows[0]?.token ?? null;
}

/** Releases only the lock this request took (not one taken over after it went stale). */
export async function releaseAnalysisLock(db: Db, userId: string, token: string): Promise<void> {
  await db.query("delete from ai_analysis_locks where user_id = $1 and started_at = $2::timestamptz", [userId, token]);
}
