import { afterEach, describe, expect, it, vi } from "vitest";
import { shrinkPhoto } from "./shrink";

/**
 * shrinkPhoto runs in the browser; these tests stub the browser APIs it uses
 * (createImageBitmap, document.createElement("canvas"), canvas.toBlob) so they run in Node.
 */

function fakeBitmap(width: number, height: number) {
  return { width, height, close: vi.fn() };
}

function fakeCanvas(result: Blob | null, { noContext = false } = {}) {
  const drawImage = vi.fn();
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => (noContext ? null : { drawImage })),
    toBlob: vi.fn<(cb: (b: Blob | null) => void, type?: string, quality?: number) => void>((cb) => cb(result)),
  };
  return { canvas, drawImage };
}

function setup(bitmap: ReturnType<typeof fakeBitmap>, canvas: ReturnType<typeof fakeCanvas>["canvas"]) {
  const createImageBitmap = vi.fn(async () => bitmap);
  const createElement = vi.fn(() => canvas);
  vi.stubGlobal("createImageBitmap", createImageBitmap);
  vi.stubGlobal("document", { createElement });
  return { createImageBitmap, createElement };
}

const photo = () => new File([new Uint8Array([1, 2, 3])], "look.heic", { type: "image/heic" });
const jpeg = () => new Blob([new Uint8Array([9])], { type: "image/jpeg" });

describe("shrinkPhoto", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("re-encodes a large phone photo as a ≤1600 px JPEG at quality 0.85", async () => {
    const bitmap = fakeBitmap(4032, 3024);
    const out = jpeg();
    const { canvas, drawImage } = fakeCanvas(out);
    const { createImageBitmap, createElement } = setup(bitmap, canvas);
    const file = photo();

    await expect(shrinkPhoto(file)).resolves.toBe(out);

    expect(createImageBitmap).toHaveBeenCalledWith(file, { imageOrientation: "from-image" });
    expect(createElement).toHaveBeenCalledWith("canvas");
    expect(canvas.width).toBe(1600);
    expect(canvas.height).toBe(1200);
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1600, 1200);
    expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), "image/jpeg", 0.85);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it("shrinks portrait photos by their height, keeping the aspect ratio", async () => {
    const { canvas } = fakeCanvas(jpeg());
    setup(fakeBitmap(3024, 4032), canvas);

    await shrinkPhoto(photo());

    expect(canvas.width).toBe(1200);
    expect(canvas.height).toBe(1600);
  });

  it("never enlarges a photo that is already small", async () => {
    const { canvas, drawImage } = fakeCanvas(jpeg());
    const bitmap = fakeBitmap(800, 600);
    setup(bitmap, canvas);

    await shrinkPhoto(photo());

    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(600);
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 800, 600);
  });

  it("falls back to the original file when the browser can't decode it", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new DOMException("bad image"))));
    const createElement = vi.fn();
    vi.stubGlobal("document", { createElement });
    const file = photo();

    await expect(shrinkPhoto(file)).resolves.toBe(file);
    expect(createElement).not.toHaveBeenCalled();
  });

  it("falls back to the original file when createImageBitmap is missing (older browsers)", async () => {
    vi.stubGlobal("createImageBitmap", undefined);
    const file = photo();

    await expect(shrinkPhoto(file)).resolves.toBe(file);
  });

  it("falls back to the original file when the canvas has no 2D context", async () => {
    const { canvas } = fakeCanvas(jpeg(), { noContext: true });
    setup(fakeBitmap(4032, 3024), canvas);
    const file = photo();

    await expect(shrinkPhoto(file)).resolves.toBe(file);
    expect(canvas.toBlob).not.toHaveBeenCalled();
  });

  it("falls back to the original file when JPEG encoding yields nothing", async () => {
    const { canvas } = fakeCanvas(null);
    setup(fakeBitmap(4032, 3024), canvas);
    const file = photo();

    await expect(shrinkPhoto(file)).resolves.toBe(file);
  });
});
