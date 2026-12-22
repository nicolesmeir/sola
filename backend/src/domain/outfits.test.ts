import { describe, expect, it } from "vitest";
import type { Category } from "./wardrobe.js";
import { requestedCount, validateOutfits } from "./outfits.js";

const owned = new Map<string, Category | null>([
  ["top1", "top"],
  ["top2", "top"],
  ["bottom1", "bottom"],
  ["dress1", "dress"],
  ["shoes1", "shoes"],
  ["coat1", "outerwear"],
  ["untyped", null],
]);
const look = (item_ids: string[], title = "Look") => ({ title, item_ids, explanation: "Because." });

describe("validateOutfits", () => {
  it("keeps complete outfits of owned pieces", () => {
    const { outfits, dropped } = validateOutfits([look(["top1", "bottom1", "shoes1"]), look(["dress1", "shoes1", "coat1"])], owned);
    expect(outfits.map((o) => o.itemIds)).toEqual([["top1", "bottom1", "shoes1"], ["dress1", "shoes1", "coat1"]]);
    expect(dropped).toBe(0);
  });

  it("drops anything with an item she doesn't own (never invented items)", () => {
    expect(validateOutfits([look(["top1", "bottom1", "shoes1", "invented-boots"])], owned).outfits).toEqual([]);
    expect(validateOutfits([look(["top1", "bottom1", "untyped", "shoes1"])], owned).outfits).toEqual([]);
  });

  it("drops incomplete, shoeless, duplicate-piece and repeated outfits", () => {
    const { outfits, dropped } = validateOutfits(
      [
        look(["top1", "shoes1"]), // no bottom
        look(["top1", "bottom1"]), // owns shoes but none in the look
        look(["top1", "top1", "bottom1", "shoes1"]), // a piece twice
        look(["top2", "bottom1", "shoes1"]),
        look(["shoes1", "bottom1", "top2"]), // same as the previous one
      ],
      owned,
    );
    expect(outfits).toHaveLength(1);
    expect(dropped).toBe(4);
  });

  it("caps the number of outfits and tidies text", () => {
    const many = [look(["top1", "bottom1", "shoes1"], "  A  "), look(["top2", "bottom1", "shoes1"]), look(["dress1", "shoes1"]), look(["dress1", "shoes1", "coat1"])];
    const { outfits } = validateOutfits(many, owned, 2);
    expect(outfits).toHaveLength(2);
    expect(outfits[0].title).toBe("A");
  });

  it("doesn't require shoes from a student who owns none", () => {
    const noShoes = new Map<string, Category | null>([["t", "top"], ["b", "bottom"]]);
    expect(validateOutfits([look(["t", "b"])], noShoes).outfits).toHaveLength(1);
  });
});

describe("requestedCount", () => {
  it("reads how many options the student wants", () => {
    expect(requestedCount("Give me 3 options for class")).toBe(3);
    expect(requestedCount("a couple of ideas for dinner")).toBe(2);
    expect(requestedCount("just one outfit please")).toBe(1);
    expect(requestedCount("what should I wear to the library?")).toBe(2);
  });
});
