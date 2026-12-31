import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EditPreferences } from "@/components/style/EditPreferences";
import { backendFetch } from "@/lib/api/backend";
import { requireProfile, STEP_PATH } from "@/lib/onboarding/guard";
import type { QuestionnaireAnswers } from "@/lib/style/questions";

export const metadata = { title: "Edit style preferences — SOLA" };

/** The onboarding questionnaire, prefilled, saved without touching onboarding. */
async function Preferences() {
  const { step } = await requireProfile();
  if (step === "style") redirect(STEP_PATH.style); // first answers go through onboarding
  const res = await backendFetch("/api/style/questionnaire");
  if (!res.ok) throw new Error(`SOLA backend /api/style/questionnaire failed with ${res.status}`);
  const { answers } = (await res.json()) as { answers: QuestionnaireAnswers | null };
  return <EditPreferences initial={answers ?? {}} />;
}

export default function PreferencesPage() {
  return (
    <Suspense fallback={null}>
      <Preferences />
    </Suspense>
  );
}
