import pg from "pg";
import { describe, expect, it, vi } from "vitest";
import { attachPoolErrorHandler } from "./pool.js";

describe("attachPoolErrorHandler", () => {
  it("turns an idle-connection error into one log line instead of a crash", () => {
    const log = vi.fn();
    // Never connects: no query is run, so no database is needed.
    const p = attachPoolErrorHandler(new pg.Pool({ host: "127.0.0.1", port: 1 }), log);
    const err = Object.assign(new Error("read EADDRNOTAVAIL"), { code: "EADDRNOTAVAIL" });

    // Without a listener, emitting 'error' would throw (and crash the process).
    expect(() => p.emit("error", err, {} as pg.PoolClient)).not.toThrow();
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toBe("[db] idle connection error, connection discarded: Error [EADDRNOTAVAIL] read EADDRNOTAVAIL");
  });

  it("an unprotected pool really would crash (guards the test above)", () => {
    const p = new pg.Pool({ host: "127.0.0.1", port: 1 });
    expect(() => p.emit("error", new Error("boom"), {} as pg.PoolClient)).toThrow("boom");
  });
});
