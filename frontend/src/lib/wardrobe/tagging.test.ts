import { describe, expect, it } from "vitest";
import { TAGGING_NOTE } from "./tagging";

describe("wardrobe notes when SOLA couldn't tag a piece", () => {
  it("a money-related pause reads as temporarily unavailable, with the manual way forward", () => {
    expect(TAGGING_NOTE.paused).toBe(
      "Automatic clothing recognition is temporarily unavailable. You can still add your piece manually by selecting its name, type and colors.",
    );
  });

  it("no note mentions budgets, money, providers or errors", () => {
    for (const text of Object.values(TAGGING_NOTE)) {
      expect(text).not.toMatch(/budget|\$|credit|spend|anthropic|claude|workspace|error/i);
    }
  });
});
