import { describe, expect, it } from "vitest";
import { missingPieceFields, PIECE_FIELD_ERRORS } from "./options";

const complete = { name: "Cream knit sweater", category: "top" as const, colors: ["cream"] };

describe("edit dialog: what's still missing before Save", () => {
  it("nothing, for a piece with a name, a type and a color", () => {
    expect(missingPieceFields(complete)).toEqual([]);
  });

  it("a missing name, including one that's only spaces", () => {
    expect(missingPieceFields({ ...complete, name: "" })).toEqual(["name"]);
    expect(missingPieceFields({ ...complete, name: "   " })).toEqual(["name"]);
  });

  it("a missing type", () => {
    expect(missingPieceFields({ ...complete, category: null })).toEqual(["type"]);
  });

  it("no color picked", () => {
    expect(missingPieceFields({ ...complete, colors: [] })).toEqual(["colors"]);
  });

  it("all three, in the order they appear on screen", () => {
    expect(missingPieceFields({ name: "", category: null, colors: [] })).toEqual(["name", "type", "colors"]);
  });

  it("clears each one as soon as that field is filled", () => {
    let piece: { name: string; category: "top" | null; colors: string[] } = { name: "", category: null, colors: [] };
    piece = { ...piece, name: "Soft knit sweater" };
    expect(missingPieceFields(piece)).toEqual(["type", "colors"]);
    piece = { ...piece, category: "top" };
    expect(missingPieceFields(piece)).toEqual(["colors"]);
    piece = { ...piece, colors: ["camel"] };
    expect(missingPieceFields(piece)).toEqual([]);
  });
});

describe("edit dialog messages", () => {
  it("are short, polite and specific to each field", () => {
    expect(PIECE_FIELD_ERRORS).toEqual({
      name: "Please add a name for this piece.",
      type: "Please choose a type.",
      colors: "Please pick at least one color.",
    });
  });
});
