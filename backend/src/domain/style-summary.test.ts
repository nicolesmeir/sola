import { describe, expect, it } from "vitest";
import {
  analyzedLooks,
  MAX_INSPIRATION_PHOTOS,
  MIN_INSPIRATION_PHOTOS,
  mustChooseLooks,
  styleInputHash,
  toStyleSummary,
} from "./style-summary.js";

const base = {
  aesthetic: "Soft Minimalism",
  palette: [
    { name: "Ivory", hex: "#fff" },
    { name: "Navy", hex: "#1F2A44" },
  ],
  key_formulas: ["A", "B", "C", "D"],
  summary: "You like clean lines.",
};

describe("toStyleSummary", () => {
  it("normalizes hex codes and trims extra formulas", () => {
    expect(toStyleSummary(base)).toEqual({
      ...base,
      palette: [
        { name: "Ivory", hex: "#FFFFFF" },
        { name: "Navy", hex: "#1F2A44" },
      ],
      key_formulas: ["A", "B", "C"],
    });
  });

  it("rejects answers that don't fit what SOLA shows", () => {
    expect(toStyleSummary({ ...base, aesthetic: "" })).toBeNull();
    expect(toStyleSummary({ ...base, palette: [{ name: "x", hex: "red" }, base.palette[1]] })).toBeNull();
    expect(toStyleSummary({ ...base, key_formulas: [] })).toBeNull();
    expect(toStyleSummary({ ...base, summary: "x".repeat(800) })).toBeNull();
  });
});

describe("styleInputHash", () => {
  const a = { aesthetic: ["quiet-luxury", "minimal"], palette: ["warm"] };
  it("ignores order", () => {
    expect(styleInputHash(["k1", "k2"], a)).toBe(styleInputHash(["k2", "k1"], { palette: ["warm"], aesthetic: ["minimal", "quiet-luxury"] }));
  });
  it("changes when photos or answers change", () => {
    const h = styleInputHash(["k1", "k2"], a);
    expect(styleInputHash(["k1", "k3"], a)).not.toBe(h);
    expect(styleInputHash(["k1", "k2"], { ...a, palette: ["cool"] })).not.toBe(h);
  });
});

describe("inspiration limits (3–8, every look analyzed)", () => {
  const looks = (n: number) => Array.from({ length: n }, (_, i) => `inspiration/u/${i}.jpg`);

  it("asks for 3 to 8 looks", () => {
    expect(MIN_INSPIRATION_PHOTOS).toBe(3);
    expect(MAX_INSPIRATION_PHOTOS).toBe(8);
  });

  it("analyzes every look when she has 8 or fewer, whatever was chosen before", () => {
    expect(analyzedLooks(looks(5), [])).toEqual(looks(5));
    expect(analyzedLooks(looks(8), looks(3))).toEqual(looks(8));
    expect(mustChooseLooks(looks(8))).toBe(false);
  });

  it("with more than 8 from before: her choice, in gallery order, at most 8, nothing deleted", () => {
    const photos = looks(12);
    expect(mustChooseLooks(photos)).toBe(true);
    expect(analyzedLooks(photos, [photos[9], photos[2]])).toEqual([photos[2], photos[9]]);
    expect(analyzedLooks(photos, photos)).toEqual(photos.slice(0, 8));
    expect(analyzedLooks(photos, ["inspiration/u/gone.jpg"])).toEqual([]); // removed looks don't count
    expect(photos).toHaveLength(12);
  });
});
