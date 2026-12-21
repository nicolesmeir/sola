import { describe, expect, it } from "vitest";
import { styleInputHash, toStyleSummary } from "./style-summary.js";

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
