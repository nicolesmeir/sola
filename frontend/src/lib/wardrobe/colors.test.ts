import { describe, expect, it } from "vitest";
import { COLOR_SWATCHES, COLORS, colorLabel, colorSwatch, isLegacyColor, LEGACY_COLORS, pickableColors, PICKER_COLORS } from "./options";

describe("wardrobe colors: Grey split into Light Grey and Dark Grey", () => {
  it("offers Light Grey and Dark Grey where Grey used to be, and no Grey", () => {
    expect(COLORS.slice(5, 9).map(colorLabel)).toEqual(["Brown", "Light Grey", "Dark Grey", "Navy"]);
    expect(COLORS).not.toContain("grey");
  });

  it("gives them distinct swatches, lighter and darker than the old grey", () => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const old = luminance(colorSwatch("grey"));
    expect(luminance(COLOR_SWATCHES["light-grey"])).toBeGreaterThan(old);
    expect(luminance(COLOR_SWATCHES["dark-grey"])).toBeLessThan(old);
    // Not the same as their nearest neighbours.
    expect(COLOR_SWATCHES["light-grey"]).not.toBe(COLOR_SWATCHES.silver);
    expect(COLOR_SWATCHES["dark-grey"]).not.toBe(COLOR_SWATCHES.black);
  });

  it("still shows a piece saved with the old grey, as Grey with its old swatch", () => {
    expect(LEGACY_COLORS).toEqual(["grey"]);
    expect(isLegacyColor("grey")).toBe(true);
    expect(isLegacyColor("light-grey")).toBe(false);
    expect(colorLabel("grey")).toBe("Grey");
    expect(colorSwatch("grey")).toBe("#9A9A9A");
    expect(["grey", "navy"].map(colorLabel).join(", ")).toBe("Grey, Navy");
  });

  it("never crashes on a color it doesn't know", () => {
    expect(colorLabel("teal")).toBe("Teal");
    expect(colorSwatch("teal")).toBe("transparent");
    expect(isLegacyColor("toString")).toBe(false);
  });
});

describe("the color picker (Colors, up to 3)", () => {
  const buttons = PICKER_COLORS.map(colorLabel);

  it("shows Light Grey and Dark Grey as its only greys, and never a Grey button", () => {
    expect(buttons.filter((b) => /grey/i.test(b))).toEqual(["Light Grey", "Dark Grey"]);
    expect(buttons).not.toContain("Grey");
    expect(PICKER_COLORS).toEqual(COLORS);
    for (const legacy of LEGACY_COLORS) expect(PICKER_COLORS).not.toContain(legacy);
  });

  it("starts a piece saved with the old grey with only the colors it has buttons for", () => {
    expect(pickableColors(["grey"])).toEqual([]);
    expect(pickableColors(["grey", "navy"])).toEqual(["navy"]);
    expect(pickableColors(["navy", "grey", "light-grey"])).toEqual(["navy", "light-grey"]);
  });

  it("keeps current colors as they are, and drops anything it doesn't know", () => {
    expect(pickableColors(["light-grey", "dark-grey"])).toEqual(["light-grey", "dark-grey"]);
    expect(pickableColors(["teal", "black"])).toEqual(["black"]);
    expect(pickableColors([])).toEqual([]);
  });
});
