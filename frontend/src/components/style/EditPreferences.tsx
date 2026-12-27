"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Questionnaire } from "@/components/onboarding/Questionnaire";
import { Icon } from "@/components/ui/Icon";
import type { QuestionnaireAnswers } from "@/lib/style/questions";

/** Edit style preferences from My Style: same questions as onboarding, no step change. */
export function EditPreferences({ initial }: { initial: QuestionnaireAnswers }) {
  const router = useRouter();
  return (
    <div className="px-margin-mobile py-space-lg lg:px-margin">
      <div className="mx-auto max-w-[1120px]">
        <Link href="/style" className="label-caps inline-flex items-center gap-2 py-2 text-on-surface-variant hover:text-on-surface">
          <Icon name="arrow_back" size={16} /> Back to My Style
        </Link>
      </div>
      <Questionnaire
        initial={initial}
        mode="profile"
        onSaved={() => {
          router.push("/style?saved=preferences");
          router.refresh();
        }}
      />
    </div>
  );
}
