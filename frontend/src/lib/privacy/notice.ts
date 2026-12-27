/** Facts the privacy page states. Kept here so tests can check them. */
export const PRIVACY_NOTICE = {
  lastUpdated: "2026-12-27",
  /** Read by the whole SOLA team during the pilot. */
  contactEmail: "solaoutfits@gmail.com",
  /** Days within which the team answers a copy or deletion request. */
  responseDays: 7,
  /** Inspiration looks the student chooses for the AI analysis (backend/src/routes/inspiration.ts). */
  analysisLooks: { min: 3, max: 8 },
} as const;
