import { describe, expect, it } from "vitest";
import { CATEGORIES, isAccessoryName, isBlazerName, isJacketName, isScarfName, isTrenchCoatName, missingForOutfits } from "./wardrobe.js";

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
    expect(CATEGORIES).toEqual(["top", "bottom", "dress", "outerwear", "trench_coat", "blazer", "jacket", "shoes", "bag", "accessory", "scarf"]);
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

describe("trench coat, blazer and jacket types", () => {
  it("come right after outerwear in the approved order, keeping every earlier type (scarf included) in place", () => {
    expect(CATEGORIES.slice(3, 8)).toEqual(["outerwear", "trench_coat", "blazer", "jacket", "shoes"]);
    const earlier = CATEGORIES.filter((c) => !["trench_coat", "blazer", "jacket"].includes(c));
    expect(earlier).toEqual(["top", "bottom", "dress", "outerwear", "shoes", "bag", "accessory", "scarf"]);
  });

  const kind = (name: string) =>
    [isTrenchCoatName(name) && "trench_coat", isBlazerName(name) && "blazer", isJacketName(name) && "jacket"].filter(Boolean);

  it.each([
    ["Camel trench coat", "trench_coat"],
    ["Beige trench", "trench_coat"],
    ["Classic belted trench coats", "trench_coat"],
    ["Navy Trench-Coat", "trench_coat"],
    ["Navy wool blazer", "blazer"],
    ["Black blazers", "blazer"],
    ["Oversized blazer jacket", "blazer"],
    ["Cream double-breasted Blazer", "blazer"],
    ["Blazer", "blazer"],
    ["Denim jacket", "jacket"],
    ["Black leather jacket", "jacket"],
    ["Khaki utility jackets", "jacket"],
    ["Cropped puffer-jacket", "jacket"],
    ["Trench jacket", "jacket"],
  ])("%s is exactly one of them: %s", (name, expected) => {
    expect(kind(name)).toEqual([expected]);
  });

  it.each(["Black wool coat", "Camel coat", "Trench-style dress", "Blazer dress", "Jacket-print top", "Trench coat belt", "Blazer coat", ""])(
    "%s is none of them (it keeps its own type)",
    (name) => {
      expect(kind(name)).toEqual([]);
    },
  );

  it("are optional layers: they never stand in for a top, bottom, dress or shoes", () => {
    expect(missingForOutfits(["trench_coat", "blazer", "jacket", "outerwear"])).toEqual(["top", "bottom", "shoes"]);
    expect(missingForOutfits(["trench_coat", "blazer", "jacket", "dress"])).toEqual(["shoes"]);
    expect(missingForOutfits(["top", "bottom", "shoes", "trench_coat", "blazer", "jacket"])).toEqual([]);
  });
});
