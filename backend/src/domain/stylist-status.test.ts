import { describe, expect, it } from "vitest";
import { todayAndRequestsLeft } from "./stylist-status.js";

const after = <T>(ms: number, value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

describe("todayAndRequestsLeft (GET /api/stylist)", () => {
  it("starts both lookups together, so the weather doesn't add to the wait", async () => {
    const started: number[] = [];
    const t0 = Date.now();
    const result = await todayAndRequestsLeft({
      today: () => (started.push(Date.now() - t0), after(300, null)),
      requestsLeft: () => (started.push(Date.now() - t0), after(300, 8)),
    });
    const took = Date.now() - t0;
    expect(result).toEqual({ today: null, requestsLeft: 8 });
    expect(Math.max(...started)).toBeLessThan(50); // both started at once
    expect(took).toBeLessThan(500); // about the slower one (300 ms), not the sum (600 ms)
  });

  it("waits only as long as the slower of the two", async () => {
    const t0 = Date.now();
    await todayAndRequestsLeft({ today: () => after(250, null), requestsLeft: () => after(20, 3) });
    const took = Date.now() - t0;
    expect(took).toBeGreaterThanOrEqual(240);
    expect(took).toBeLessThan(450);
  });

  it("passes today's weather through", async () => {
    const day = { date: "2027-01-02", minC: 9, maxC: 17, rainChance: 20, conditions: "clear sky" };
    expect(await todayAndRequestsLeft({ today: async () => day, requestsLeft: async () => 5 })).toEqual({ today: day, requestsLeft: 5 });
  });
});
