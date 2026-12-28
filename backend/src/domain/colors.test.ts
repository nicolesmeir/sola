import { describe, expect, it } from "vitest";
import { COLORS, LEGACY_COLORS, STORED_COLORS } from "./wardrobe.js";

describe("wardrobe colors: grey split into light-grey and dark-grey", () => {
  it("offers light-grey and dark-grey where grey used to be, and no grey", () => {
    expect(COLORS.slice(5, 9)).toEqual(["brown", "light-grey", "dark-grey", "navy"]);
    expect(COLORS).not.toContain("grey");
    expect(COLORS).toHaveLength(22);
  });

  it("still accepts grey on saved pieces, as a legacy color only", () => {
    expect(LEGACY_COLORS).toEqual(["grey"]);
    expect(STORED_COLORS).toEqual([...COLORS, "grey"]);
    expect(new Set(STORED_COLORS).size).toBe(STORED_COLORS.length);
  });
});
