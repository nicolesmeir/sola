import { describe, expect, it } from "vitest";
import { COLOR_LIMIT_NOTICE, MAX_PIECE_COLORS, tapColor } from "./color-picker";

describe("color pills (up to 3)", () => {
  it("picks up to 3 colors without any notice", () => {
    let picked: string[] = [];
    for (const c of ["cream", "navy", "camel"]) {
      const next = tapColor(picked, c);
      expect(next.atLimit).toBe(false);
      picked = next.colors;
    }
    expect(picked).toEqual(["cream", "navy", "camel"]);
    expect(MAX_PIECE_COLORS).toBe(3);
  });

  it("refuses a 4th color and keeps the first 3 exactly as they were", () => {
    const picked = ["cream", "navy", "camel"] as const;
    expect(tapColor(picked, "red")).toEqual({ colors: ["cream", "navy", "camel"], atLimit: true });
    expect(picked).toEqual(["cream", "navy", "camel"]); // not changed in place
  });

  it("unpicking one clears the limit and makes room for another", () => {
    const fewer = tapColor(["cream", "navy", "camel"], "navy");
    expect(fewer).toEqual({ colors: ["cream", "camel"], atLimit: false });
    expect(tapColor(fewer.colors, "red")).toEqual({ colors: ["cream", "camel", "red"], atLimit: false });
  });

  it("can always unpick, even at the limit", () => {
    expect(tapColor(["cream", "navy", "camel"], "cream")).toEqual({ colors: ["navy", "camel"], atLimit: false });
  });

  it("says how to pick another, politely", () => {
    expect(COLOR_LIMIT_NOTICE).toBe("You can select up to 3 colors — unselect one to pick another.");
  });
});
