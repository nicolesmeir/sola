import { z } from "zod";

/**
 * Allowed answers for each style-questionnaire question. The question copy lives in
 * frontend/src/lib/style/questions.ts; the backend only needs the option ids, so it can
 * validate answers itself instead of trusting the client. scripts/contracts.test.mjs
 * fails if the two drift apart.
 */
export const QUESTION_OPTIONS = {
  aesthetic: ["quiet-luxury", "french-classic", "academic-tailored", "elevated-casual"],
  palette: ["warm-neutrals", "earthy", "soft-pastels", "noir-navy"],
  silhouette: ["relaxed", "tailored", "flowing"],
  occasions: ["lectures", "library", "presentations", "brunch-evenings", "internship", "gym"],
} as const;

/**
 * Questions where the student picks exactly one option (radio buttons in the form).
 * Must match the frontend's `multiple: false` questions; scripts/contracts.test.mjs checks this.
 */
export const SINGLE_CHOICE_QUESTIONS = ["silhouette"] as const;

/** 1+ answers (at most `max`) from this question's own option ids, with no repeats. */
const answer = <T extends readonly [string, ...string[]]>(ids: T, max: number = ids.length) =>
  z
    .array(z.enum(ids))
    .min(1)
    .max(max)
    .refine((a) => new Set(a).size === a.length, "Duplicate answers");

/** Every question must be answered, and unknown keys are rejected (nothing extra gets stored). */
export const answersSchema = z.strictObject({
  aesthetic: answer(QUESTION_OPTIONS.aesthetic),
  palette: answer(QUESTION_OPTIONS.palette),
  silhouette: answer(QUESTION_OPTIONS.silhouette, 1),
  occasions: answer(QUESTION_OPTIONS.occasions),
});

export type Answers = z.infer<typeof answersSchema>;
