import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { WEB_APP_MANIFEST } from "./manifest";

const publicDir = fileURLToPath(new URL("../../../public", import.meta.url));

/** Reads a PNG's width and height from its IHDR chunk. */
function pngSize(path: string) {
  const b = readFileSync(path);
  expect(b.subarray(1, 4).toString("ascii")).toBe("PNG");
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
}

describe("web app manifest", () => {
  it("opens SOLA full screen on the stylist, in the app's colours", () => {
    expect(WEB_APP_MANIFEST).toMatchObject({ short_name: "SOLA", start_url: "/stylist", display: "standalone", lang: "en" });
    expect(WEB_APP_MANIFEST.theme_color).toBe("#fbf9f6");
    expect(WEB_APP_MANIFEST.background_color).toBe("#fbf9f6");
  });

  it("is listed as lifestyle only, never shopping (SOLA doesn't sell or suggest buying)", () => {
    expect(WEB_APP_MANIFEST.categories).toEqual(["lifestyle"]);
  });

  it("lists 192 and 512 px icons plus a maskable one", () => {
    const icons = WEB_APP_MANIFEST.icons ?? [];
    expect(icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  });

  it("points only at icon files that exist, with the sizes it claims", () => {
    for (const icon of WEB_APP_MANIFEST.icons ?? []) {
      const file = `${publicDir}${icon.src}`;
      expect(existsSync(file), icon.src).toBe(true);
      expect(pngSize(file)).toBe(icon.sizes);
    }
  });
});
