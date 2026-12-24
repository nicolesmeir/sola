import { describe, expect, it } from "vitest";
import { clampText } from "./text.js";

describe("clampText", () => {
  it("leaves short text alone (tidying whitespace)", () => {
    expect(clampText("  Easy and polished.  ", 300)).toBe("Easy and polished.");
  });

  it("keeps whole sentences that fit", () => {
    const s1 = "Your cream ribbed knit sweater with the grey pleated trousers is relaxed but polished enough for two seminars.";
    const s2 = "The penny loafers keep you comfortable all day.";
    const s3 = "The camel trench handles the cool morning, and your brown tote has room for your notebooks and laptop.";
    const out = clampText(`${s1} ${s2} ${s3}`, 200);
    expect(out).toBe(`${s1} ${s2}`);
    expect(out.length).toBeLessThanOrEqual(200);
  });

  it("never cuts a word: ends at a whole word with an ellipsis when no sentence fits", () => {
    const long =
      "The Cream ribbed knit sweater with the Grey pleated tailored trousers feels polished but comfortable in true quiet luxury style while the Camel double breasted trench coat keeps you warm as it drops to around 13°C tonight and the Black leather penny loafers and Brown leather tote add warmth to the outfit";
    const out = clampText(long, 300);
    expect(out.length).toBeLessThanOrEqual(300);
    expect(out.endsWith("…")).toBe(true);
    const lastWord = out.slice(0, -1).split(" ").at(-1)!;
    expect(long.split(" ")).toContain(lastWord); // a complete word from the original
  });

  it("the real cut-off examples from the live test now end cleanly", () => {
    const real =
      "Your cream ribbed knit sweater with the grey pleated tailored trousers is relaxed but still polished enough for two seminars, and the black leather penny loafers keep you comfortable all day. The camel double-breasted trench handles the cool morning, and your brown leather tote has room for your notebooks.";
    const out = clampText(real, 300);
    expect(out).toBe(
      "Your cream ribbed knit sweater with the grey pleated tailored trousers is relaxed but still polished enough for two seminars, and the black leather penny loafers keep you comfortable all day.",
    );
  });

  it("handles closing quotes, temperatures and no spaces", () => {
    expect(clampText("It's “perfect.” Truly lovely for dinner tonight, honestly.", 20)).toBe("It's “perfect.”");
    expect(clampText("a".repeat(50), 10)).toBe("aaaaaaaaa…");
  });

  it("never splits an emoji, and stays fast on huge text without punctuation", () => {
    expect(clampText("😀".repeat(20), 5)).toBe("😀😀😀😀…");
    const t0 = Date.now();
    const out = clampText("word ".repeat(5000), 300);
    expect(Date.now() - t0).toBeLessThan(50);
    expect(out.length).toBeLessThanOrEqual(300);
  });
});
