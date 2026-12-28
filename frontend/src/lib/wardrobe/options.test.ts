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
    expect(CATEGORIES.map((c) => CATEGORY_NAMES[c])).toEqual(["Top", "Bottom", "Dress", "Outerwear", "Trench Coat", "Shoes", "Bag", "Accessory", "Scarf"]);
    expect(CATEGORY_LABELS.scarf).toBe("Scarves");
  });

  it("titles an unnamed scarf by its type, and never counts as a top, bottom or shoes", () => {
    expect(itemTitle({ name: "", category: "scarf" })).toBe("Scarf");
    expect(missingForOutfits(["scarf", "dress"])).toEqual(["shoes"]);
  });
});

describe("trench coat type", () => {
  it("is offered right after Outerwear, as Trench Coat", () => {
    const names = CATEGORIES.map((c) => CATEGORY_NAMES[c]);
    expect(names.slice(names.indexOf("Outerwear"), names.indexOf("Outerwear") + 2)).toEqual(["Outerwear", "Trench Coat"]);
    expect(CATEGORY_NAMES.trench_coat).toBe("Trench Coat");
    expect(CATEGORY_LABELS.trench_coat).toBe("Trench Coats");
  });

  it("titles an unnamed trench coat by its type, and never counts as a top, bottom or shoes", () => {
    expect(itemTitle({ name: "", category: "trench_coat" })).toBe("Trench Coat");
    expect(missingForOutfits(["trench_coat", "top", "bottom"])).toEqual(["shoes"]);
  });
});
