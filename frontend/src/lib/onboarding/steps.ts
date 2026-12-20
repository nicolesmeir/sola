import { ONBOARDING_ORDER, type OnboardingStep } from "@/lib/types";

/** Where each onboarding step lives. "done" sends users into the app. */
export const STEP_PATH: Record<OnboardingStep, string> = {
  style: "/onboarding/style",
  inspiration: "/onboarding/inspiration",
  wardrobe: "/onboarding/wardrobe",
  review: "/onboarding/review",
  done: "/stylist",
};

/** True when `a` comes after `b` in the onboarding order. */
export function isAfter(a: OnboardingStep, b: OnboardingStep) {
  return ONBOARDING_ORDER.indexOf(a) > ONBOARDING_ORDER.indexOf(b);
}

/**
 * Where a user on step `current` should be sent when opening onboarding page `page`,
 * or null if they may stay. Users may revisit earlier steps but not skip ahead;
 * finished users go to the app.
 */
export function onboardingRedirect(page: OnboardingStep, current: OnboardingStep): string | null {
  if (current === "done") return STEP_PATH.done;
  if (isAfter(page, current)) return STEP_PATH[current];
  return null;
}

/** Where an app page should send a user who hasn't finished onboarding, or null. */
export function appRedirect(current: OnboardingStep): string | null {
  return current === "done" ? null : STEP_PATH[current];
}
