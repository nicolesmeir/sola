import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { forAnalysis, ImageRejected, normalizeUpload, sniffImageFormat } from "./normalize.js";

const make = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#e8b4b8" } });

describe("sniffImageFormat", () => {
  it("recognizes formats by their bytes, not their names", async () => {
    expect(sniffImageFormat(await make(10, 10).jpeg().toBuffer())).toBe("jpeg");
    expect(sniffImageFormat(await make(10, 10).png().toBuffer())).toBe("png");
    expect(sniffImageFormat(await make(10, 10).webp().toBuffer())).toBe("webp");
    expect(sniffImageFormat(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImageFormat(Buffer.from("GIF89a"))).toBeNull();
  });
});

describe("normalizeUpload", () => {
  it("re-encodes to a JPEG without EXIF/GPS data", async () => {
    const withExif = await make(800, 600)
      .jpeg()
      .withExif({ IFD0: { Copyright: "secret-owner" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "32/1 4/1 0/1" } })
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    const out = await normalizeUpload(withExif);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();
    expect(out.includes(Buffer.from("secret-owner"))).toBe(false);
  });

  it("downsizes large photos to 1600 px and accepts PNG/WebP", async () => {
    const out = await normalizeUpload(await make(4000, 2000).png().toBuffer());
    expect(await sharp(out).metadata()).toMatchObject({ format: "jpeg", width: 1600, height: 800 });
    expect((await sharp(await normalizeUpload(await make(300, 300).webp().toBuffer())).metadata()).format).toBe("jpeg");
  });

  it("rejects non-images, disguised files, tiny and oversized files", async () => {
    await expect(normalizeUpload(Buffer.from("hello"))).rejects.toThrow(/JPG, PNG or WebP/);
    const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("<script>")]);
    await expect(normalizeUpload(fakePng)).rejects.toThrow(/couldn't read/);
    await expect(normalizeUpload(await make(50, 50).jpeg().toBuffer())).rejects.toThrow(/too small/);
    await expect(normalizeUpload(new Uint8Array(9 * 1024 * 1024))).rejects.toBeInstanceOf(ImageRejected);
    await expect(normalizeUpload(new Uint8Array())).rejects.toThrow(/empty/);
  });
});

describe("forAnalysis", () => {
  it("makes a smaller copy for Claude (≤1024 px)", async () => {
    const out = await forAnalysis(await make(1600, 1200).jpeg().toBuffer());
    expect(await sharp(out).metadata()).toMatchObject({ width: 1024, height: 768 });
  });
});
