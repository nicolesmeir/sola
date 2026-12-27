/**
 * The accessibility statement must name a coordinator with contact details and a
 * last-updated date (Israeli Service Accessibility Regulations, reg. 35).
 */
import { describe, expect, it } from "vitest";
import { ACCESSIBILITY_STATEMENT } from "./statement";

describe("accessibility statement details", () => {
  const { coordinator, lastUpdated } = ACCESSIBILITY_STATEMENT;

  it("names an accessibility coordinator", () => {
    expect(coordinator.name.trim()).not.toBe("");
  });

  it("gives a valid contact email", () => {
    expect(coordinator.email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  });

  it("has a real last-updated date that is not in the future", () => {
    expect(lastUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const date = new Date(`${lastUpdated}T00:00:00Z`);
    expect(Number.isNaN(date.getTime())).toBe(false);
    expect(date.toISOString().slice(0, 10)).toBe(lastUpdated);
    expect(date.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("keeps an optional phone number in a dialable format when set", () => {
    if (coordinator.phone) expect(coordinator.phone).toMatch(/^\+?[\d\s-]{7,}$/);
  });
});
