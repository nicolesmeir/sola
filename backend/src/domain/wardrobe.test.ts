import { describe, expect, it } from "vitest";
import { missingForOutfits } from "./wardrobe.js";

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
