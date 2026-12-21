import { describe, expect, it } from "vitest";
import { initialOf, isActive, NAV_ITEMS } from "./nav";

describe("NAV_ITEMS", () => {
  it("matches the Stitch navigation, with unbuilt pages marked Soon (no href)", () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(["AI Stylist", "My Wardrobe", "My Style"]);
    expect(NAV_ITEMS.find((i) => i.label === "AI Stylist")?.href).toBe("/stylist");
    expect(NAV_ITEMS.find((i) => i.label === "My Wardrobe")?.href).toBe("/wardrobe");
    expect(NAV_ITEMS.filter((i) => !i.href).map((i) => i.label)).toEqual(["My Style"]);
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
