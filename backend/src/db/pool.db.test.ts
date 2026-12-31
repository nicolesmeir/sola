import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { attachPoolErrorHandler } from "./pool.js";

/**
 * Reproduces what Neon does to idle connections (closes them server-side) and checks the
 * backend survives and recovers, instead of crashing on pg's unhandled 'error' event.
 */
describe.skipIf(!TEST_DATABASE_URL)("pool survives connections killed by the server", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
  });
  afterAll(async () => db?.cleanup());

  it("logs, discards the dead connection, and serves the next query", async () => {
    const log = vi.fn();
    attachPoolErrorHandler(db.app!, log);

    await db.app!.query("select 1"); // leaves an idle connection in the pool
    const { rows } = await db.owner.query<{ killed: number }>(
      "select count(pg_terminate_backend(pid))::int as killed from pg_stat_activity where usename = $1",
      [db.appRole],
    );
    expect(rows[0].killed).toBeGreaterThan(0);

    await vi.waitFor(() => expect(log).toHaveBeenCalled(), { timeout: 5_000 });
    expect(log.mock.calls[0][0]).toMatch(/^\[db\] idle connection error, connection discarded:/);

    const after = await db.app!.query<{ ok: number }>("select 1 as ok");
    expect(after.rows[0].ok).toBe(1);
  });
});
