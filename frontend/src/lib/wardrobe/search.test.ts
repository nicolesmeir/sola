import { describe, expect, it } from "vitest";
import { matchesSearch } from "./search";

const sweater = { name: "Cream knit sweater", category: "top" as const, colors: ["cream" as const, "navy" as const] };
const trousers = { name: "Charcoal wide-leg trousers", category: "bottom" as const, colors: ["black" as const] };
const untagged = { name: "", category: null, colors: [] };

describe("My Wardrobe search", () => {
  it("an empty or blank query matches every piece", () => {
    expect(matchesSearch(sweater, "")).toBe(true);
    expect(matchesSearch(untagged, "   ")).toBe(true);
  });

  it("matches the name, ignoring case and surrounding spaces", () => {
    expect(matchesSearch(sweater, "KNIT")).toBe(true);
    expect(matchesSearch(sweater, "  sweater ")).toBe(true);
    expect(matchesSearch(trousers, "sweater")).toBe(false);
  });

  it("matches the type and the colors", () => {
    expect(matchesSearch(sweater, "top")).toBe(true);
    expect(matchesSearch(trousers, "Bottom")).toBe(true);
    expect(matchesSearch(sweater, "navy")).toBe(true);
    expect(matchesSearch(trousers, "black")).toBe(true);
    expect(matchesSearch(trousers, "navy")).toBe(false);
  });

  it("every word must match somewhere", () => {
    expect(matchesSearch(sweater, "cream top")).toBe(true);
    expect(matchesSearch(sweater, "navy sweater")).toBe(true);
    expect(matchesSearch(sweater, "cream bottom")).toBe(false);
  });

  it("a piece with no name, type or colors is found by its displayed title, New piece", () => {
    expect(matchesSearch(untagged, "new piece")).toBe(true);
    expect(matchesSearch(untagged, "New")).toBe(true);
    expect(matchesSearch(untagged, "top")).toBe(false);
    expect(matchesSearch(sweater, "new")).toBe(false); // a named piece isn't a "New piece"
  });
});

describe("My Wardrobe search: words match from their start", () => {
  const tailored = { name: "Grey pleated tailored trousers", category: "bottom" as const, colors: ["grey" as const] };
  const layered = { name: "Structured layered blazer", category: "blazer" as const, colors: ["navy" as const] };

  it('"red" doesn\'t find "tailored", "structured" or "layered"', () => {
    expect(matchesSearch(tailored, "red")).toBe(false);
    expect(matchesSearch(layered, "red")).toBe(false);
    expect(matchesSearch(tailored, "ored")).toBe(false);
  });

  it('a word\'s start still matches: "cre" finds Cream, "tail" finds tailored', () => {
    expect(matchesSearch(sweater, "cre")).toBe(true);
    expect(matchesSearch(tailored, "tail")).toBe(true);
    expect(matchesSearch(layered, "struct lay")).toBe(true);
  });

  it("hyphenated names match on each part, and so does the query", () => {
    expect(matchesSearch(trousers, "leg")).toBe(true);
    expect(matchesSearch(trousers, "wide-leg")).toBe(true);
    expect(matchesSearch(trousers, "ide")).toBe(false);
  });
});

describe("My Wardrobe search: plural types", () => {
  it.each([
    ["tops", "top"],
    ["dresses", "dress"],
    ["bags", "bag"],
    ["scarves", "scarf"],
    ["accessories", "accessory"],
    ["trench coats", "trench_coat"],
    ["jackets", "jacket"],
  ] as const)("%s finds a %s", (query, category) => {
    expect(matchesSearch({ name: "", category, colors: [] }, query)).toBe(true);
  });

  it("plurals don't match another type", () => {
    expect(matchesSearch(sweater, "dresses")).toBe(false);
    expect(matchesSearch(trousers, "tops")).toBe(false);
  });
});
