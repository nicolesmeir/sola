import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isSurveyUrl, SURVEY_URL } from "./survey";

describe("pilot survey link", () => {
  it("is the published Google Form, over https, with no tracking parameters", () => {
    expect(isSurveyUrl(SURVEY_URL)).toBe(true);
    expect(new URL(SURVEY_URL).search).toBe("");
  });

  it("refuses anything that isn't a published Google Form", () => {
    expect(isSurveyUrl("http://docs.google.com/forms/d/e/abc/viewform")).toBe(false);
    expect(isSurveyUrl("https://evil.example/forms/d/e/abc/viewform")).toBe(false);
    expect(isSurveyUrl("https://docs.google.com/forms/d/abc/edit")).toBe(false);
    expect(isSurveyUrl("not a url")).toBe(false);
  });

  it("is documented, with its limitations, in docs/PILOT_SURVEY.md", () => {
    const doc = fileURLToPath(new URL("../../../../docs/PILOT_SURVEY.md", import.meta.url));
    expect(existsSync(doc)).toBe(true);
    const text = readFileSync(doc, "utf8");
    expect(text).toMatch(/Do not collect/);
    expect(text).toMatch(/Duplicates are possible/);
    expect(text).toMatch(/question 5 minus question 6/);
  });
});
