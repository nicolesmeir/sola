/**
 * The stylist answers in the student's own language (Hebrew, Arabic, English...), while
 * the structured parts the app reads stay fixed (user decision 2026-12-27).
 */
import { describe, expect, it } from "vitest";
import { STYLIST_PROMPT_VERSION, STYLIST_SYSTEM } from "./stylist.js";

describe("stylist prompt: reply language", () => {
  it("answers message, titles and explanations in the language of her request", () => {
    expect(STYLIST_SYSTEM).toMatch(/Language: write message, every title and every explanation in the language of her request/);
    for (const lang of ["Hebrew", "Arabic", "English"]) expect(STYLIST_SYSTEM).toContain(lang);
  });

  it("picks one language when she mixes them", () => {
    expect(STYLIST_SYSTEM).toContain("If she mixes languages, use the one most of her request is in.");
  });

  it("keeps the missing types as the app's English values", () => {
    expect(STYLIST_SYSTEM).toContain("Keep missing as the given English type values");
  });

  it("is a new prompt version, so logs show which requests used it", () => {
    expect(STYLIST_PROMPT_VERSION).toBe("stylist-v3");
  });
});
