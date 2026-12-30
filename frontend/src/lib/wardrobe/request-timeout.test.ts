import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PIECE_REQUEST_TIMEOUT_MS, RequestTimedOut, withTimeout } from "./request-timeout";

describe("withTimeout (piece dialog save/delete)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("passes an answer through, and leaves no timer behind", async () => {
    await expect(withTimeout(Promise.resolve({ item: "ok" }))).resolves.toEqual({ item: "ok" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes a failure through unchanged", async () => {
    const boom = new Error("connection reset");
    await expect(withTimeout(Promise.reject(boom))).rejects.toBe(boom);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("gives up on a request that never answers, exactly at the limit", async () => {
    const hanging = withTimeout(new Promise(() => {}));
    const outcome = vi.fn();
    hanging.then(outcome, outcome);
    await vi.advanceTimersByTimeAsync(PIECE_REQUEST_TIMEOUT_MS - 1);
    expect(outcome).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(outcome).toHaveBeenCalledWith(expect.any(RequestTimedOut));
  });

  it("ignores an answer that arrives after it gave up", async () => {
    let answer!: (v: string) => void;
    const late = withTimeout(new Promise<string>((r) => (answer = r)), 1_000);
    const result = late.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1_000);
    answer("too late");
    expect(await result).toBeInstanceOf(RequestTimedOut);
  });

  it("is bounded: 20 seconds", () => {
    expect(PIECE_REQUEST_TIMEOUT_MS).toBe(20_000);
  });
});
