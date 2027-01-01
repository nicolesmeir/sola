import { createHash } from "node:crypto";

/** The code the backend returns (HTTP 409) when a student uploads a photo she already has. */
export const DUPLICATE_PHOTO = "duplicate_photo";

/**
 * SHA-256, lowercase hex, of exactly the bytes a student uploaded (before re-encoding). The
 * browser hashes the same bytes it sends (frontend/src/lib/wardrobe/photo-hash.ts), so both
 * sides agree; scripts/contracts.test.mjs checks that.
 */
export const photoSha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
