import { describe, expect, it } from "vitest";
import { selectionStatus, toggleLook } from "./selection";

const gallery = ["a", "b", "c", "d", "e"];

describe("toggleLook", () => {
  it("adds a look in gallery order and removes a chosen one", () => {
    expect(toggleLook(["a", "d"], "b", gallery, 8)).toEqual(["a", "b", "d"]);
    expect(toggleLook(["a", "b", "d"], "b", gallery, 8)).toEqual(["a", "d"]);
  });

  it("returns null when all analysis slots are taken (it can still be removed)", () => {
    expect(toggleLook(["a", "b"], "c", gallery, 2)).toBeNull();
    expect(toggleLook(["a", "b"], "a", gallery, 2)).toEqual(["b"]);
  });
});

describe("selectionStatus", () => {
  const limits = { min: 3, analyze: 8 };
  it("says how many looks are chosen and what's still needed", () => {
    expect(selectionStatus(0, 0, limits)).toBe("Add 3 or more looks. SOLA analyzes up to 8 of them.");
    expect(selectionStatus(2, 2, limits)).toBe("2 of 2 looks chosen for analysis. Choose at least 3.");
    expect(selectionStatus(1, 5, limits)).toBe("1 of 5 looks chosen for analysis. Choose at least 3.");
    expect(selectionStatus(5, 5, limits)).toBe("5 of 5 looks chosen for analysis.");
    expect(selectionStatus(8, 12, limits)).toBe("8 of 8 looks chosen for analysis (up to 8).");
    expect(selectionStatus(6, 12, limits)).toBe("6 of 8 looks chosen for analysis (up to 8).");
  });
});
