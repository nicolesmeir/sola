import { describe, expect, it } from "vitest";
import { createMemoryStorage, isOwnInspirationKey, isOwnPhotoKey, newInspirationKey, newPhotoKey } from "./photos.js";

const maya = "6f1c2f2e-6a0b-4d8e-9a43-1f7c0b9d2e11";
const noa = "0b8f3c1d-2e4a-4f6b-8c9d-7e5a3b1c2d40";

describe("inspiration keys", () => {
  it("are made inside the user's own folder", () => {
    expect(newInspirationKey(maya)).toMatch(new RegExp(`^inspiration/${maya}/[0-9a-f-]{36}\\.jpg$`));
    expect(() => newInspirationKey("../etc")).toThrow();
  });

  it("only belong to their owner, and only when well formed", () => {
    const key = newInspirationKey(maya);
    expect(isOwnInspirationKey(maya, key)).toBe(true);
    expect(isOwnInspirationKey(noa, key)).toBe(false);
    for (const bad of [
      `inspiration/${maya}/../${noa}/x.jpg`,
      `wardrobe/${maya}/${maya}.jpg`,
      `inspiration/${maya}/${maya}.jpg/extra`,
      `/inspiration/${maya}/${maya}.jpg`,
      42,
      null,
    ]) {
      expect(isOwnInspirationKey(maya, bad), String(bad)).toBe(false);
    }
  });
});

describe("memory storage (local/tests only)", () => {
  it("stores, shows as a data URL, and deletes", async () => {
    const s = createMemoryStorage();
    const key = newInspirationKey(maya);
    await s.put(key, Buffer.from("jpeg"));
    expect(await s.get(key)).toEqual(Buffer.from("jpeg"));
    expect(await s.displayUrl(key)).toBe(`data:image/jpeg;base64,${Buffer.from("jpeg").toString("base64")}`);
    await s.delete(key);
    await expect(s.get(key)).rejects.toThrow();
  });
});

describe("wardrobe keys", () => {
  it("live in their own folder and never pass as another kind or user", () => {
    const key = newPhotoKey("wardrobe", maya);
    expect(key).toMatch(new RegExp(`^wardrobe/${maya}/[0-9a-f-]{36}\\.jpg$`));
    expect(isOwnPhotoKey("wardrobe", maya, key)).toBe(true);
    expect(isOwnPhotoKey("wardrobe", noa, key)).toBe(false);
    expect(isOwnPhotoKey("inspiration", maya, key)).toBe(false);
    expect(isOwnInspirationKey(maya, key)).toBe(false);
  });
});
