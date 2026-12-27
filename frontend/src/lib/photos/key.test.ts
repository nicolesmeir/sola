import { describe, expect, it } from "vitest";
import { photoKeyFrom } from "./key";

const U = "952e0c9a-a93b-44c0-9636-4c6b8dbefaa2";
const F = "16edac64-c2d0-4a8a-bec5-1188f8674dc8.jpg";

describe("photoKeyFrom", () => {
  it("accepts a wardrobe or inspiration photo key", () => {
    expect(photoKeyFrom(["wardrobe", U, F])).toBe(`wardrobe/${U}/${F}`);
    expect(photoKeyFrom(["inspiration", U, F])).toBe(`inspiration/${U}/${F}`);
  });

  it("refuses anything else (no path tricks, other folders or file types)", () => {
    for (const bad of [
      ["outfits", U, F],
      ["wardrobe", "..", F],
      ["wardrobe", U, "..", F],
      ["wardrobe", U, "x.png"],
      ["wardrobe", U.toUpperCase(), F],
      ["wardrobe", `${U}%2F..`, F],
      ["wardrobe", U],
      [],
    ]) {
      expect(photoKeyFrom(bad)).toBeNull();
    }
    expect(photoKeyFrom(undefined)).toBeNull();
  });
});
