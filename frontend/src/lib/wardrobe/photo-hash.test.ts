import { describe, expect, it } from "vitest";
import { duplicateNote, photoSha256 } from "./photo-hash";

describe("photoSha256", () => {
  it("is the standard SHA-256, as lowercase hex", async () => {
    expect(await photoSha256(new Blob(["abc"]))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("is the same for the same bytes and different for different bytes", async () => {
    const a = new Uint8Array([255, 216, 255, 224, 1, 2, 3]);
    expect(await photoSha256(new Blob([a]))).toBe(await photoSha256(new Blob([a.slice()])));
    expect(await photoSha256(new Blob([a]))).not.toBe(await photoSha256(new Blob([new Uint8Array([255, 216, 255, 224, 1, 2, 4])])));
  });
});

describe("duplicateNote", () => {
  it("says nothing when no photo was a duplicate", () => {
    expect(duplicateNote(0)).toBeNull();
  });

  it("explains one or several photos already in My Wardrobe", () => {
    expect(duplicateNote(1)).toBe("That photo is already in My Wardrobe, so it wasn't added again.");
    expect(duplicateNote(3)).toBe("3 photos are already in My Wardrobe, so they weren't added again.");
  });
});
