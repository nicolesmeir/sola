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

/** 1+ answers from this question's own option ids, with no repeats. */
const answer = <T extends readonly [string, ...string[]]>(ids: T) =>
  z
    .array(z.enum(ids))
    .min(1)
    .max(ids.length)
    .refine((a) => new Set(a).size === a.length, "Duplicate answers");

/** Every question must be answered, and unknown keys are rejected (nothing extra gets stored). */
export const answersSchema = z.strictObject({
  aesthetic: answer(QUESTION_OPTIONS.aesthetic),
  palette: answer(QUESTION_OPTIONS.palette),
  silhouette: answer(QUESTION_OPTIONS.silhouette),
  occasions: answer(QUESTION_OPTIONS.occasions),
});

export type Answers = z.infer<typeof answersSchema>;
