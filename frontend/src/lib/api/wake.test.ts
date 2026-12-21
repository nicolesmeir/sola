import { describe, expect, it, vi } from "vitest";
import { isBackendAsleep, whileWaking } from "./wake";

/** The shape undici throws: TypeError("fetch failed") with the socket error as `cause`. */
const fetchFailed = (...codes: string[]) =>
  Object.assign(new TypeError("fetch failed"), {
    cause: Object.assign(new AggregateError(codes.map((code) => Object.assign(new Error(code), { code, syscall: "connect" }))), {
      code: codes[0],
    }),
  });

describe("isBackendAsleep", () => {
  it("recognizes refused or timed-out connections (seen live on Railway)", () => {
    expect(isBackendAsleep(fetchFailed("ECONNREFUSED", "ECONNREFUSED"))).toBe(true);
    expect(isBackendAsleep(fetchFailed("ETIMEDOUT", "ECONNREFUSED"))).toBe(true);
  });
  it("does not retry errors where the request may have been sent", () => {
    expect(isBackendAsleep(fetchFailed("ECONNRESET"))).toBe(false);
    // A timeout while reading (request already sent) must not be retried.
    const readTimeout = Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("t"), { code: "ETIMEDOUT", syscall: "read" }) });
    expect(isBackendAsleep(readTimeout)).toBe(false);
    expect(isBackendAsleep(new Error("boom"))).toBe(false);
    expect(isBackendAsleep(null)).toBe(false);
  });
});

describe("whileWaking", () => {
  const sleep = vi.fn(async () => {});

  it("retries until the backend answers", async () => {
    const attempt = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(fetchFailed("ECONNREFUSED"))
      .mockRejectedValueOnce(fetchFailed("ETIMEDOUT"))
      .mockResolvedValue("ok");
    expect(await whileWaking(attempt, { sleep })).toBe("ok");
    expect(attempt).toHaveBeenCalledTimes(3);
  });

  it("gives up after the last delay, and never retries other errors", async () => {
    const asleep = vi.fn(async () => Promise.reject(fetchFailed("ECONNREFUSED")));
    await expect(whileWaking(asleep, { delays: [1, 1], sleep })).rejects.toThrow("fetch failed");
    expect(asleep).toHaveBeenCalledTimes(3);
    const broken = vi.fn(async () => Promise.reject(new Error("boom")));
    await expect(whileWaking(broken, { sleep })).rejects.toThrow("boom");
    expect(broken).toHaveBeenCalledTimes(1);
  });
});
