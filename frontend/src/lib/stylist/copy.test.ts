import { describe, expect, it } from "vitest";
import { greetingFor, OCCASIONS, stylistReply } from "./copy";

describe("greetingFor", () => {
  it("follows the student's local hour", () => {
    expect(greetingFor(5)).toBe("Good morning");
    expect(greetingFor(11)).toBe("Good morning");
    expect(greetingFor(12)).toBe("Good afternoon");
    expect(greetingFor(17)).toBe("Good afternoon");
    expect(greetingFor(18)).toBe("Good evening");
    expect(greetingFor(2)).toBe("Good evening");
  });
});

describe("stylistReply", () => {
  it("asks unfinished students to finish setup, and never promises an outfit", () => {
    expect(stylistReply(false)).toMatch(/finish your style setup/i);
  });

  it("tells finished students outfits are coming next", () => {
    expect(stylistReply(true)).toMatch(/coming next/i);
  });
});

describe("OCCASIONS", () => {
  it("matches the Stitch starter pills", () => {
    expect(OCCASIONS.map((o) => o.label)).toEqual(["University", "Dinner", "Casual Day"]);
  });
});
