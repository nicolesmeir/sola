"use server";

import { redirect } from "next/navigation";
import { backendFetch } from "@/lib/api/backend";
import { SESSION_EXPIRED_PATH, STEP_PATH } from "@/lib/onboarding/guard";
import { answersSchema } from "@/lib/style/answers";

/** Saves questionnaire answers. `from` = where the form lives (onboarding or /style). */
export async function saveQuestionnaire(
  answers: unknown,
  from: "onboarding" | "profile",
): Promise<{ error: string } | void> {
  const parsed = answersSchema.safeParse(answers);
  if (!parsed.success) return { error: "Please answer every question." };

  // Onboarding saves and moves on to the next step in one backend call. The backend
  // validates the answers again and decides the step, so a client can't skip ahead.
  const res = await (from === "onboarding"
    ? backendFetch("/api/onboarding/style", { method: "POST", body: parsed.data })
    : backendFetch("/api/style/questionnaire", { method: "PUT", body: parsed.data })
  ).catch(() => null);

  if (res?.status === 401) redirect(SESSION_EXPIRED_PATH);
  if (res?.status === 409) redirect(STEP_PATH.done); // onboarding already finished
  if (!res?.ok) return { error: "We couldn't save your answers. Please try again." };

  if (from === "onboarding") redirect(STEP_PATH.inspiration);
}
