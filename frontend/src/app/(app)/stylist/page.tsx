import { Suspense } from "react";
import { StylistSkeleton } from "@/components/ui/Skeleton";
import { StylistChat } from "@/components/stylist/StylistChat";
import { backendFetch } from "@/lib/api/backend";
import { requireProfile, STEP_PATH } from "@/lib/onboarding/guard";
import type { StylistStatus } from "@/lib/stylist/types";

export const metadata = { title: "AI Stylist — SOLA" };

async function Stylist() {
  const { displayName, step } = await requireProfile(); // shared with the shell (cached per request)
  let status: StylistStatus | null = null;
  if (step === "done") {
    const res = await backendFetch("/api/stylist");
    if (!res.ok) throw new Error(`SOLA backend /api/stylist failed with ${res.status}`);
    status = (await res.json()) as StylistStatus;
  }
  return <StylistChat name={displayName} onboardingDone={step === "done"} setupHref={STEP_PATH[step]} status={status} />;
}

export default function StylistPage() {
  return (
    <Suspense fallback={<StylistSkeleton />}>
      <Stylist />
    </Suspense>
  );
}
