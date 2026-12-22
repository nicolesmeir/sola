import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { backendFetch } from "@/lib/api/backend";
import { formatDisplayName } from "@/lib/text/names";
import type { OnboardingStep } from "@/lib/types";
import { appRedirect, onboardingRedirect, STEP_PATH } from "./steps";

export { STEP_PATH };

/** Where to send someone whose session cookie the backend no longer accepts (clears it, then /login). */
export const SESSION_EXPIRED_PATH = "/session/expired";

type Me = {
  user: { name: string; email: string };
  profile: { displayName: string | null; onboardingStep: OnboardingStep };
};

/**
 * Loads the signed-in user's profile from the backend, redirecting if signed out.
 * Cached per request, so the app shell and the page share one /api/me call.
 */
export const requireProfile = cache(async function requireProfile() {
  const res = await backendFetch("/api/me");
  if (res.status === 401) redirect(SESSION_EXPIRED_PATH);
  if (!res.ok) throw new Error(`SOLA backend /api/me failed with ${res.status}`);
  const me = (await res.json()) as Me;
  return {
    user: me.user,
    // Shown capitalized everywhere ("nicole" → "Nicole"); the stored name is unchanged.
    displayName: formatDisplayName(me.profile.displayName),
    step: me.profile.onboardingStep,
  };
});

/**
 * Onboarding pages: users may revisit earlier steps but not skip ahead.
 * Finished users are sent to the app.
 */
export async function requireOnboardingStep(page: OnboardingStep) {
  const ctx = await requireProfile();
  const to = onboardingRedirect(page, ctx.step);
  if (to) redirect(to);
  return ctx;
}

/** App pages: unfinished users are sent back to their onboarding step. */
export async function requireOnboarded() {
  const ctx = await requireProfile();
  const to = appRedirect(ctx.step);
  if (to) redirect(to);
  return ctx;
}
