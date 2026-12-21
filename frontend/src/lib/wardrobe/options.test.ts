import { describe, expect, it } from "vitest";
import { itemTitle, missingForOutfits, varietyHint } from "./options";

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
