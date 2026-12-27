/** Facts the privacy page states. Kept here so tests can check them. */
export const PRIVACY_NOTICE = {
  lastUpdated: "2026-12-27",
  contactEmail: "solaoutfits@gmail.com",
  /** Minutes a photo link stays valid (backend/src/storage/photos.ts). */
  photoLinkMinutes: 10,
} as const;
