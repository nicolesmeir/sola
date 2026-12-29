/**
 * When an AI call is refused for money reasons (SOLA's cap or Anthropic's limit), students
 * get a calm "temporarily unavailable" message. Budgets, amounts, providers and technical
 * details stay in the backend logs.
 */
import { describe, expect, it } from "vitest";
import { COPY } from "./inspiration.js";
import { STYLIST_COPY } from "./stylist.js";

const FORBIDDEN = /budget|\$|usd|dollar|credit|spend|anthropic|claude|workspace|pilot|quota|error code|\b4\d\d\b|\b5\d\d\b/i;

describe("money-related AI refusals: what students read", () => {
  it("the stylist: temporarily unavailable, her wardrobe and preferences are safe, try later", () => {
    expect(STYLIST_COPY.budget).toBe(
      "SOLA's AI stylist is temporarily unavailable. Your wardrobe and style preferences are safely saved. Please try again later.",
    );
  });

  it("the style analysis: temporarily unavailable, her looks and preferences are safe, try later", () => {
    expect(COPY.budget).toBe(
      "SOLA's style analysis is temporarily unavailable. Your looks and style preferences are safely saved. Please try again later.",
    );
  });

  it.each([["stylist", STYLIST_COPY.budget], ["style analysis", COPY.budget]])("%s: no financial or technical details", (_, text) => {
    expect(text).not.toMatch(FORBIDDEN);
  });
});
