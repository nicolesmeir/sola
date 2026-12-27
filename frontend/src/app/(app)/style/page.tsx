import Link from "next/link";
import { Suspense } from "react";
import { StyleSkeleton } from "@/components/ui/Skeleton";
import { MyStyle } from "@/components/style/MyStyle";
import { Icon } from "@/components/ui/Icon";
import { backendFetch } from "@/lib/api/backend";
import { requireProfile, STEP_PATH } from "@/lib/onboarding/guard";
import type { QuestionnaireAnswers } from "@/lib/style/questions";
import type { InspirationView } from "@/lib/types";

export const metadata = { title: "My Style — SOLA" };

/**
 * My Style: the student's AI style analysis, inspiration looks and questionnaire answers,
 * all editable any time. Opening the page never starts a (paid) analysis: only the
 * Reanalyze button does, through the same limits and reuse rules as onboarding.
 */
async function Style() {
  const { step } = await requireProfile(); // shared with the shell (cached per request)
  if (step === "style") {
    return (
      <div className="mx-auto max-w-md px-margin-mobile py-space-2xl text-center">
        <h1 className="font-serif text-headline-lg-mobile">My Style</h1>
        <p className="mt-4 text-body-md font-light text-on-surface-variant">
          Your style profile starts with a short questionnaire. It only takes a minute.
        </p>
        <Link
          href={STEP_PATH[step]}
          className="label-caps mt-space-lg inline-flex h-12 items-center gap-2 rounded-full bg-primary-container px-7 text-white hover:bg-[#363432]"
        >
          Continue setup <Icon name="arrow_forward" size={16} />
        </Link>
      </div>
    );
  }
  const [inspiration, questionnaire] = await Promise.all([backendFetch("/api/inspiration"), backendFetch("/api/style/questionnaire")]);
  if (!inspiration.ok) throw new Error(`SOLA backend /api/inspiration failed with ${inspiration.status}`);
  if (!questionnaire.ok) throw new Error(`SOLA backend /api/style/questionnaire failed with ${questionnaire.status}`);
  const { answers } = (await questionnaire.json()) as { answers: QuestionnaireAnswers | null };
  const view = (await inspiration.json()) as InspirationView;
  // Next keeps a visited page's client state; a new key whenever the saved data changes
  // (e.g. after editing preferences) makes the page start from the fresh data.
  const key = JSON.stringify([answers, view.photos.map((p) => p.key), view.selected, view.latest?.upToDate, view.latest?.analyzedAt]);
  return <MyStyle key={key} initial={view} answers={answers ?? {}} />;
}

export default function StylePage() {
  return (
    <Suspense fallback={<StyleSkeleton />}>
      <Style />
    </Suspense>
  );
}
