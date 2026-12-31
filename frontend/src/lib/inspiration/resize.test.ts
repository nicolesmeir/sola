import { describe, expect, it } from "vitest";
import { fitWithin, takeFiles } from "./resize";

describe("fitWithin", () => {
  it("shrinks the long edge to 1600 and keeps the aspect ratio", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: 1600 });
  });
  it("never enlarges small photos", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("takeFiles", () => {
  it("keeps only as many files as still fit", () => {
    expect(takeFiles(["a", "b", "c"], 6, 8)).toEqual({ take: ["a", "b"], skipped: 1 });
    expect(takeFiles(["a"], 8, 8)).toEqual({ take: [], skipped: 1 });
    expect(takeFiles(["a", "b"], 0, 8)).toEqual({ take: ["a", "b"], skipped: 0 });
  });
});
