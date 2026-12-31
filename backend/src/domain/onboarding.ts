/** Required onboarding order (PRD §4.2). Mirrors frontend/src/lib/types.ts ONBOARDING_ORDER. */
export const ONBOARDING_ORDER = ["style", "inspiration", "wardrobe", "review", "done"] as const;
export type OnboardingStep = (typeof ONBOARDING_ORDER)[number];

export function isOnboardingStep(value: unknown): value is OnboardingStep {
  return typeof value === "string" && (ONBOARDING_ORDER as readonly string[]).includes(value);
}
