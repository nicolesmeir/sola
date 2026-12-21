/**
 * Every uploaded photo is decoded and re-encoded here before it's stored, so SOLA keeps
 * only a clean JPEG: no EXIF/GPS location, no embedded scripts or second file hidden in
 * the bytes, sensible dimensions. The client's file name and MIME type are ignored; the
 * format is detected from the bytes themselves.
 */
import sharp from "sharp";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_STORED_EDGE = 1600;
const ANALYSIS_EDGE = 1024;
const MIN_EDGE = 100;
const MAX_INPUT_PIXELS = 40_000_000;

export type ImageFormat = "jpeg" | "png" | "webp";

/** Recognizes JPEG, PNG and WebP by their magic bytes. */
export function sniffImageFormat(bytes: Uint8Array): ImageFormat | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "png";
  if (
    b.length >= 12 &&
    String.fromCharCode(...b.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...b.subarray(8, 12)) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export class ImageRejected extends Error {}

/** Validates and re-encodes an upload to a metadata-free JPEG (≤1600 px on the long edge). */
export async function normalizeUpload(bytes: Uint8Array): Promise<Buffer> {
  if (bytes.byteLength === 0) throw new ImageRejected("That file is empty.");
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new ImageRejected("Please use photos under 8 MB.");
  if (!sniffImageFormat(bytes)) throw new ImageRejected("Please upload a JPG, PNG or WebP photo.");

  try {
    const img = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", pages: 1 });
    const meta = await img.metadata();
    if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < MIN_EDGE) {
      throw new ImageRejected("That photo is too small. Please use a larger image.");
    }
    return await img
      .rotate() // apply the camera's orientation before the EXIF data is dropped
      .flatten({ background: "#ffffff" })
      .resize({ width: MAX_STORED_EDGE, height: MAX_STORED_EDGE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer(); // sharp writes no metadata unless asked to
  } catch (err) {
    if (err instanceof ImageRejected) throw err;
    throw new ImageRejected("We couldn't read that photo. Please try another one.");
  }
}

/** A smaller copy for Claude: fewer image tokens, lower cost, same styling detail. */
export async function forAnalysis(jpeg: Buffer): Promise<Buffer> {
  return sharp(jpeg)
    .resize({ width: ANALYSIS_EDGE, height: ANALYSIS_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
}
