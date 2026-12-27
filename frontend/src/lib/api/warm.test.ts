import { beforeEach, describe, expect, it, vi } from "vitest";
import { claimWarmUp, resetWarmUp, warmBackend } from "./warm";

const refused = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED", syscall: "connect" } });

describe("claimWarmUp", () => {
  beforeEach(resetWarmUp);
  it("allows one warm-up per minute", () => {
    expect(claimWarmUp(1_000)).toBe(true);
    expect(claimWarmUp(30_000)).toBe(false);
    expect(claimWarmUp(61_000)).toBe(true);
  });
});

describe("warmBackend", () => {
  it("pings /health and retries while the backend is still waking", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(refused()).mockResolvedValueOnce(new Response("{}", { status: 200 }));
    expect(await warmBackend("http://backend.internal:8080", { fetch, delays: [0, 0] })).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][0]).toBe("http://backend.internal:8080/health");
  });

  it("never throws (best effort)", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("boom"));
    expect(await warmBackend("http://x", { fetch, delays: [] })).toBe(false);
  });
});
