import { Suspense } from "react";
import { backendFetch } from "@/lib/api/backend";
import { requireOnboardingStep } from "@/lib/onboarding/guard";
import { Questionnaire } from "@/components/onboarding/Questionnaire";
import type { QuestionnaireAnswers } from "@/lib/style/questions";

export const metadata = { title: "Your style — SOLA" };

async function StyleStep() {
  await requireOnboardingStep("style");
  const res = await backendFetch("/api/style/questionnaire");
  const { answers } = res.ok ? ((await res.json()) as { answers: QuestionnaireAnswers }) : { answers: {} };
  return <Questionnaire initial={answers ?? {}} mode="onboarding" />;
}

export default function StyleStepPage() {
  return (
    <Suspense fallback={null}>
      <StyleStep />
    </Suspense>
  );
}
