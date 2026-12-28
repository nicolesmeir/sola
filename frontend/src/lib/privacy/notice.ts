/** Facts the privacy page states. Kept here so tests can check them. */
export const PRIVACY_NOTICE = {
  lastUpdated: "2026-12-28",
  /** Read by the whole SOLA team during the pilot. */
  contactEmail: "solaoutfits@gmail.com",
  /** Days within which the team answers a copy or deletion request. */
  responseDays: 7,
  /** Inspiration looks in one AI analysis (MIN/MAX_INSPIRATION_PHOTOS in backend/src/domain/style-summary.ts). */
  analysisLooks: { min: 3, max: 8 },
} as const;
