import { Suspense } from "react";
import { ReviewStep } from "@/components/onboarding/ReviewStep";
import { backendFetch } from "@/lib/api/backend";
import { requireOnboardingStep } from "@/lib/onboarding/guard";
import type { InspirationView } from "@/lib/types";
import type { WardrobeView } from "@/lib/wardrobe/options";

export const metadata = { title: "Review — SOLA" };

async function Review() {
  await requireOnboardingStep("review");
  const [style, wardrobe] = await Promise.all([backendFetch("/api/inspiration"), backendFetch("/api/wardrobe")]);
  if (!style.ok || !wardrobe.ok) throw new Error("SOLA backend failed to load the review step");
  return <ReviewStep style={(await style.json()) as InspirationView} wardrobe={(await wardrobe.json()) as WardrobeView} />;
}

export default function ReviewStepPage() {
  return (
    <Suspense fallback={null}>
      <Review />
    </Suspense>
  );
}
