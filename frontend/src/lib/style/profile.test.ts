import { describe, expect, it } from "vitest";
import { answeredQuestions, formatAnalyzedOn, formulaLabel, isLightColor } from "./profile";

describe("formatAnalyzedOn", () => {
  it("formats the analysis date the same everywhere (UTC)", () => {
    expect(formatAnalyzedOn("2026-12-24T23:30:00.000Z")).toBe("24 Dec 2026");
    expect(formatAnalyzedOn(null)).toBeNull();
    expect(formatAnalyzedOn("not a date")).toBeNull();
  });
});

describe("formulaLabel", () => {
  it("letters the outfit formulas", () => {
    expect([0, 1, 2].map(formulaLabel)).toEqual(["Formula A", "Formula B", "Formula C"]);
  });
});

describe("answeredQuestions", () => {
  it("lists every question with the picked options, ignoring unknown ids", () => {
    const rows = answeredQuestions({ palette: ["noir-navy", "nope"], silhouette: ["tailored"] });
    expect(rows.map((r) => r.question.id)).toEqual(["aesthetic", "palette", "silhouette", "occasions"]);
    expect(rows[0].picked).toEqual([]);
    expect(rows[1].picked.map((o) => o.label)).toEqual(["Timeless Noir & Navy"]);
    expect(rows[2].picked.map((o) => o.label)).toEqual(["Tailored & Structured"]);
  });
});

describe("isLightColor", () => {
  it("outlines only very light swatches", () => {
    expect(isLightColor("#F6F0E6")).toBe(true);
    expect(isLightColor("#FFFFFF")).toBe(true);
    expect(isLightColor("#C8A27A")).toBe(false);
    expect(isLightColor("#1F1E1D")).toBe(false);
    expect(isLightColor("bad")).toBe(false);
  });
});
