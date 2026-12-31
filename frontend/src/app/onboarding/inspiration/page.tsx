import { Suspense } from "react";
import { InspirationUpload } from "@/components/onboarding/InspirationUpload";
import { backendFetch } from "@/lib/api/backend";
import { requireOnboardingStep } from "@/lib/onboarding/guard";
import type { InspirationView } from "@/lib/types";

export const metadata = { title: "Your inspiration — SOLA" };

async function InspirationStep() {
  await requireOnboardingStep("inspiration");
  const res = await backendFetch("/api/inspiration");
  if (!res.ok) throw new Error(`SOLA backend /api/inspiration failed with ${res.status}`);
  return <InspirationUpload initial={(await res.json()) as InspirationView} />;
}

export default function InspirationStepPage() {
  return (
    <Suspense fallback={null}>
      <InspirationStep />
    </Suspense>
  );
}
