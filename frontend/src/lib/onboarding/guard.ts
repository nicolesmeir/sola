import "server-only";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import type { OnboardingStep } from "@/lib/types";
import { appRedirect, isAfter, onboardingRedirect, STEP_PATH } from "./steps";

export { STEP_PATH };

/** Loads the signed-in user's profile, redirecting to /login if signed out. */
export async function requireProfile() {
  const { supabase, user } = await getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, display_name, onboarding_step")
    .eq("id", user.id)
    .single();
  return {
    supabase,
    user,
    displayName: (profile?.display_name as string | null) ?? null,
    step: ((profile?.onboarding_step as OnboardingStep | undefined) ?? "style"),
  };
}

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

/** Moves the user forward (never backwards) in onboarding. */
export async function advanceTo(
  ctx: Awaited<ReturnType<typeof requireProfile>>,
  next: OnboardingStep,
) {
  if (isAfter(next, ctx.step)) {
    await ctx.supabase.from("profiles").update({ onboarding_step: next }).eq("id", ctx.user.id);
  }
}
