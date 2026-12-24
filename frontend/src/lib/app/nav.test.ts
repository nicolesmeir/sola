import { describe, expect, it } from "vitest";
import { initialOf, isActive, NAV_ITEMS } from "./nav";

describe("NAV_ITEMS", () => {
  it("matches the Stitch navigation; every page is built (no Soon items)", () => {
    expect(NAV_ITEMS.map((i) => [i.label, i.href])).toEqual([
      ["AI Stylist", "/stylist"],
      ["My Wardrobe", "/wardrobe"],
      ["My Style", "/style"],
    ]);
    expect(isActive("/style/preferences", "/style")).toBe(true);
    expect(isActive("/stylist", "/style")).toBe(false);
  });
});

describe("isActive", () => {
  it("matches the page and its sub-pages only", () => {
    expect(isActive("/stylist", "/stylist")).toBe(true);
    expect(isActive("/stylist/history", "/stylist")).toBe(true);
    expect(isActive("/stylistic", "/stylist")).toBe(false);
    expect(isActive("/stylist", undefined)).toBe(false);
  });
});

describe("initialOf", () => {
  it("uses the first letter of the name", () => {
    expect(initialOf("maya")).toBe("M");
    expect(initialOf("  Noa ")).toBe("N");
    expect(initialOf("אביטל")).toBe("א");
  });

  it("returns null when there's no letter", () => {
    expect(initialOf(null)).toBeNull();
    expect(initialOf("   ")).toBeNull();
    expect(initialOf("123")).toBeNull();
  });
});
