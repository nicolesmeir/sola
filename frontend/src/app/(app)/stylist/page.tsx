import { Suspense } from "react";
import { StylistChat } from "@/components/stylist/StylistChat";
import { requireProfile, STEP_PATH } from "@/lib/onboarding/guard";

export const metadata = { title: "AI Stylist — SOLA" };

async function Stylist() {
  const { displayName, step } = await requireProfile(); // shared with the shell (cached per request)
  return <StylistChat name={displayName} onboardingDone={step === "done"} setupHref={STEP_PATH[step]} />;
}

export default function StylistPage() {
  return (
    <Suspense fallback={null}>
      <Stylist />
    </Suspense>
  );
}
