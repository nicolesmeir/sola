import { Suspense } from "react";
import { WardrobeManager } from "@/components/wardrobe/WardrobeManager";
import { backendFetch } from "@/lib/api/backend";
import { requireOnboardingStep } from "@/lib/onboarding/guard";
import type { WardrobeView } from "@/lib/wardrobe/options";

export const metadata = { title: "Your wardrobe — SOLA" };

async function WardrobeStep() {
  await requireOnboardingStep("wardrobe");
  const res = await backendFetch("/api/wardrobe");
  if (!res.ok) throw new Error(`SOLA backend /api/wardrobe failed with ${res.status}`);
  return <WardrobeManager initial={(await res.json()) as WardrobeView} mode="onboarding" />;
}

export default function WardrobeStepPage() {
  return (
    <Suspense fallback={null}>
      <WardrobeStep />
    </Suspense>
  );
}
