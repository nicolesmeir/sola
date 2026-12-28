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

  it("a piece with no name, type or colors only matches an empty search", () => {
    expect(matchesSearch(untagged, "top")).toBe(false);
  });
});
