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
  it("says how many looks are selected and the 3–8 rule", () => {
    expect(selectionStatus(0, 0, limits)).toBe("Add 3 or more looks. SOLA analyzes up to 8 of them.");
    expect(selectionStatus(1, 5, limits)).toBe("1 look selected · Choose 3–8 for analysis.");
    expect(selectionStatus(5, 5, limits)).toBe("5 looks selected · Choose 3–8 for analysis.");
    expect(selectionStatus(6, 12, limits)).toBe("6 looks selected · Choose 3–8 for analysis.");
    expect(selectionStatus(8, 8, limits)).toBe("8 looks selected · Choose 3–8 for analysis."); // nothing left to choose
  });

  it("once all 8 spots are taken, says to deselect a look before choosing another", () => {
    expect(selectionStatus(8, 12, limits)).toBe(
      "8 looks selected · Choose 3–8 for analysis. All 8 spots are taken: deselect a look to choose another.",
    );
  });
});
