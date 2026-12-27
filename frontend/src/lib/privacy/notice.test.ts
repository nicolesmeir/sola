import { describe, expect, it } from "vitest";
import { PRIVACY_NOTICE } from "./notice";

describe("PRIVACY_NOTICE", () => {
  it("has a real date that isn't in the future", () => {
    const d = new Date(PRIVACY_NOTICE.lastUpdated);
    expect(Number.isNaN(d.getTime())).toBe(false);
    expect(d.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("gives a valid contact email", () => {
    expect(PRIVACY_NOTICE.contactEmail).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  });

  it("promises a short, realistic answer time", () => {
    expect(PRIVACY_NOTICE.responseDays).toBeGreaterThan(0);
    expect(PRIVACY_NOTICE.responseDays).toBeLessThanOrEqual(30);
  });
});
