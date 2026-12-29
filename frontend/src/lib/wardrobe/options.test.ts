import { describe, expect, it } from "vitest";
import { CATEGORIES, CATEGORY_NAMES, itemTitle, missingForOutfits, varietyHint } from "./options";
import { CATEGORY_LABELS } from "@/lib/types";

describe("missingForOutfits / varietyHint", () => {
  it("nudges towards a top, a bottom and shoes", () => {
    expect(varietyHint(missingForOutfits([]))).toBe("Add a top, a bottom and shoes (or a dress) so SOLA can put together complete outfits.");
    expect(varietyHint(missingForOutfits(["top", "bottom"]))).toBe("Add shoes so SOLA can put together complete outfits.");
    expect(varietyHint(missingForOutfits(["dress", "shoes", null]))).toBeNull();
  });
});

describe("itemTitle", () => {
  it("uses the name, then the type, then a placeholder", () => {
    expect(itemTitle({ name: "Black boots", category: "shoes" })).toBe("Black boots");
    expect(itemTitle({ name: "", category: "shoes" })).toBe("Shoes");
    expect(itemTitle({ name: "", category: null })).toBe("New piece");
  });
});

describe("scarf type", () => {
  it("is offered right after Accessory, in the same singular style as the other types", () => {
    expect(CATEGORIES.map((c) => CATEGORY_NAMES[c])).toEqual(["Top", "Bottom", "Dress", "Outerwear", "Trench Coat", "Blazer", "Jacket", "Shoes", "Bag", "Accessory", "Scarf"]);
    expect(CATEGORY_LABELS.scarf).toBe("Scarves");
  });

  it("titles an unnamed scarf by its type, and never counts as a top, bottom or shoes", () => {
    expect(itemTitle({ name: "", category: "scarf" })).toBe("Scarf");
    expect(missingForOutfits(["scarf", "dress"])).toEqual(["shoes"]);
  });
});

describe("trench coat, blazer and jacket types", () => {
  it("are offered right after Outerwear, as Trench Coat, Blazer and Jacket", () => {
    const names = CATEGORIES.map((c) => CATEGORY_NAMES[c]);
    const at = names.indexOf("Outerwear");
    expect(names.slice(at, at + 4)).toEqual(["Outerwear", "Trench Coat", "Blazer", "Jacket"]);
    expect([CATEGORY_LABELS.trench_coat, CATEGORY_LABELS.blazer, CATEGORY_LABELS.jacket]).toEqual(["Trench Coats", "Blazers", "Jackets"]);
  });

  it("title an unnamed piece by its type, and never count as a top, bottom or shoes", () => {
    expect(itemTitle({ name: "", category: "trench_coat" })).toBe("Trench Coat");
    expect(itemTitle({ name: "", category: "blazer" })).toBe("Blazer");
    expect(itemTitle({ name: "", category: "jacket" })).toBe("Jacket");
    expect(missingForOutfits(["trench_coat", "blazer", "jacket", "top", "bottom"])).toEqual(["shoes"]);
  });
});
