import { describe, expect, it } from "vitest";
import { hasUnsavedChanges } from "./piece-changes";

const opened = { name: "Cream knit sweater", category: "top", colors: ["cream", "navy"] };

describe("edit dialog: unsaved changes", () => {
  it("none when nothing changed", () => {
    expect(hasUnsavedChanges(opened, { ...opened })).toBe(false);
  });

  it("a new name, type or set of colors", () => {
    expect(hasUnsavedChanges(opened, { ...opened, name: "Soft knit sweater" })).toBe(true);
    expect(hasUnsavedChanges(opened, { ...opened, category: "outerwear" })).toBe(true);
    expect(hasUnsavedChanges(opened, { ...opened, colors: ["cream"] })).toBe(true);
    expect(hasUnsavedChanges(opened, { ...opened, colors: ["cream", "navy", "camel"] })).toBe(true);
    expect(hasUnsavedChanges(opened, { ...opened, colors: ["cream", "camel"] })).toBe(true);
  });

  it("not for the same colors in another order (unpicked and picked again)", () => {
    expect(hasUnsavedChanges(opened, { ...opened, colors: ["navy", "cream"] })).toBe(false);
  });

  it("not for spaces around the same name", () => {
    expect(hasUnsavedChanges(opened, { ...opened, name: "  Cream knit sweater " })).toBe(false);
  });

  it("not once she changes a field back", () => {
    const edited = { ...opened, name: "Soft knit sweater", category: "outerwear" };
    expect(hasUnsavedChanges(opened, edited)).toBe(true);
    expect(hasUnsavedChanges(opened, { ...edited, name: "Cream knit sweater", category: "top" })).toBe(false);
  });

  it("a piece with no type yet: choosing one is a change", () => {
    const untyped = { name: "", category: null, colors: [] };
    expect(hasUnsavedChanges(untyped, { ...untyped })).toBe(false);
    expect(hasUnsavedChanges(untyped, { ...untyped, category: "top" })).toBe(true);
  });
});
