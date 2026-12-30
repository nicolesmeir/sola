import { describe, expect, it } from "vitest";
import { chooseStatus, galleryStatus, toggleLook } from "./selection";

const limits = { min: 3, max: 8 };

describe("galleryStatus", () => {
  it("asks for 3 to 8 looks and says all of them are analyzed", () => {
    expect(galleryStatus(0, limits)).toBe("Add 3 to 8 looks. SOLA analyzes all of them.");
    expect(galleryStatus(1, limits)).toBe("1 of 8 looks · Add at least 3 for the analysis.");
    expect(galleryStatus(2, limits)).toBe("2 of 8 looks · Add at least 3 for the analysis.");
    expect(galleryStatus(3, limits)).toBe("3 of 8 looks · All of them are in your analysis.");
    expect(galleryStatus(8, limits)).toBe("8 of 8 looks · All of them are in your analysis.");
  });
});

describe("chooseStatus (students with more than 8 looks from before)", () => {
  it("explains the choice and that nothing is deleted for her", () => {
    expect(chooseStatus(8, 12, limits)).toBe(
      "You have 12 looks from before, and SOLA now analyzes up to 8. Choose which 8 to use (8 chosen). Your other looks stay until you delete them.",
    );
    expect(chooseStatus(2, 12, limits)).toMatch(/\(2 chosen\).*Choose at least 3\.$/);
  });
});

describe("toggleLook", () => {
  const gallery = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
  it("adds in gallery order, removes, and refuses a 9th", () => {
    expect(toggleLook(["c"], "a", gallery, 8)).toEqual(["a", "c"]);
    expect(toggleLook(["a", "c"], "a", gallery, 8)).toEqual(["c"]);
    expect(toggleLook(gallery.slice(0, 8), "j", gallery, 8)).toBeNull();
  });
});
