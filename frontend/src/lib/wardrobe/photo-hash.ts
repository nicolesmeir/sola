/** The code the backend returns (HTTP 409) when a student uploads a photo she already has. */
export const DUPLICATE_PHOTO = "duplicate_photo";

/**
 * SHA-256, lowercase hex, of exactly the bytes that will be uploaded: the backend hashes the
 * same bytes (backend/src/domain/photo-hash.ts), and scripts/contracts.test.mjs checks they agree.
 */
export async function photoSha256(photo: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await photo.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** What she sees when photos weren't added because they're already in her wardrobe. */
export function duplicateNote(count: number): string | null {
  if (count <= 0) return null;
  return count === 1
    ? "That photo is already in My Wardrobe, so it wasn't added again."
    : `${count} photos are already in My Wardrobe, so they weren't added again.`;
}
