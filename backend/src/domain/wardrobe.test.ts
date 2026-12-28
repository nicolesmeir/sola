import { describe, expect, it } from "vitest";
import { CATEGORIES, isAccessoryName, isScarfName, missingForOutfits } from "./wardrobe.js";

describe("missingForOutfits", () => {
  it("asks for a top, a bottom and shoes", () => {
    expect(missingForOutfits([])).toEqual(["top", "bottom", "shoes"]);
    expect(missingForOutfits(["top", "top", "bag"])).toEqual(["bottom", "shoes"]);
  });
  it("counts a dress as both halves, and ignores untyped pieces", () => {
    expect(missingForOutfits(["dress", "shoes", null])).toEqual([]);
    expect(missingForOutfits(["top", "bottom", null])).toEqual(["shoes"]);
  });
});

describe("isAccessoryName", () => {
  it.each([
    "Silver watch",
    "Rose gold smartwatch",
    "Gold chain bracelet",
    "Beaded bangles",
    "Gold ring",
    "Stacking rings",
    "Pearl necklace",
    "Gold chain",
    "Silver chains",
    "Heart pendant",
    "Black baseball cap",
    "Straw sun hat",
    "Navy knit beanie",
    "Wool beret",
  ])("%s is an accessory", (name) => {
    expect(isAccessoryName(name)).toBe(true);
  });

  it.each([
    "Cap-sleeve blouse",
    "Chain-strap shoulder bag",
    "Ring-detail sandals",
    "Watch-print tee",
    "Spring floral dress",
    "Hatched wool coat",
    "Capri trousers",
    "Cream knit sweater",
  ])("%s is not (only the last word counts)", (name) => {
    expect(isAccessoryName(name)).toBe(false);
  });

  it("ignores case, extra spaces and punctuation", () => {
    expect(isAccessoryName("  GOLD   Hoop  RING  ")).toBe(true);
    expect(isAccessoryName("Baseball cap.")).toBe(true);
    expect(isAccessoryName("Bucket-hat")).toBe(true);
  });

  it("is false for an empty name", () => {
    expect(isAccessoryName("")).toBe(false);
    expect(isAccessoryName("   ")).toBe(false);
  });

  it("uses the existing accessory category, not a new one", () => {
    expect(CATEGORIES).toContain("accessory");
    expect(CATEGORIES).not.toContain("accessories");
  });
});

describe("scarf type", () => {
  it("comes right after accessory, keeping every earlier type in place", () => {
    expect(CATEGORIES).toEqual(["top", "bottom", "dress", "outerwear", "shoes", "bag", "accessory", "scarf"]);
    expect(CATEGORIES).not.toContain("scarves");
  });

  it.each(["Cream wool scarf", "Silk scarves", "Black pashmina", "Grey knit snood", "Camel cashmere wrap", "Plaid shawl"])(
    "%s is a scarf",
    (name) => {
      expect(isScarfName(name)).toBe(true);
      expect(isAccessoryName(name)).toBe(false);
    },
  );

  it.each(["Wrap dress", "Scarf-print blouse", "Wrap-around skirt", "Shawl-collar cardigan", ""])("%s is not", (name) => {
    expect(isScarfName(name)).toBe(false);
  });
});
