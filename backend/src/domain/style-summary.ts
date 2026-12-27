import { createHash } from "node:crypto";
import { z } from "zod";

/**
 * Inspiration: up to 15 looks in the gallery (user decision 2026-12-26). The student picks
 * 3–8 of them for the AI analysis, so each analysis stays as cheap as before.
 */
export const MIN_INSPIRATION_PHOTOS = 3;
export const MAX_INSPIRATION_PHOTOS = 15;
export const MAX_ANALYZED_PHOTOS = 8;

/** Spending safeguard: Claude style analyses per student per UTC day (approved plan). */
export const USER_DAILY_ANALYSES = 2;

/**
 * Bump when the prompt or output shape changes, so saved summaries made with the old
 * prompt are no longer reused.
 */
export const STYLE_PROMPT_VERSION = "style-analysis-v1";

/** The shape Claude is asked to return (structured outputs). Kept to plain types. */
export const styleAnalysisOutput = z.object({
  aesthetic: z.string(),
  palette: z.array(z.object({ name: z.string(), hex: z.string() })),
  key_formulas: z.array(z.string()),
  summary: z.string(),
});
export type StyleAnalysisOutput = z.infer<typeof styleAnalysisOutput>;

/** What SOLA stores and shows (frontend `StyleSummary`). Stricter than the model's format. */
export const styleSummarySchema = z.strictObject({
  aesthetic: z.string().trim().min(1).max(80),
  palette: z
    .array(z.strictObject({ name: z.string().trim().min(1).max(40), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/) }))
    .min(2)
    .max(6),
  key_formulas: z.array(z.string().trim().min(1).max(200)).min(1).max(3),
  summary: z.string().trim().min(1).max(700),
});
export type StyleSummary = z.infer<typeof styleSummarySchema>;

/**
 * Turns the model's answer into a stored summary: trims extra items, normalizes hex
 * colors, then validates strictly. Returns null if it still doesn't fit (treated as a
 * technical failure, so the student's daily analysis is refunded).
 */
export function toStyleSummary(output: StyleAnalysisOutput): StyleSummary | null {
  const hex = (h: string) => {
    const v = h.trim().replace(/^#?/, "#");
    return /^#[0-9a-fA-F]{3}$/.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join("")}` : v;
  };
  const parsed = styleSummarySchema.safeParse({
    aesthetic: output.aesthetic,
    palette: output.palette.slice(0, 6).map((p) => ({ name: p.name, hex: hex(p.hex).toUpperCase() })),
    key_formulas: output.key_formulas.slice(0, 3),
    summary: output.summary,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * Fingerprint of everything the analysis depends on. Same photos + same answers + same
 * prompt → same hash → the saved summary is reused without calling Claude.
 */
export function styleInputHash(photoKeys: readonly string[], answers: Record<string, readonly string[]>): string {
  const canonicalAnswers = Object.fromEntries(
    Object.keys(answers)
      .sort()
      .map((k) => [k, [...answers[k]].sort()]),
  );
  const payload = JSON.stringify({ v: STYLE_PROMPT_VERSION, photos: [...photoKeys].sort(), answers: canonicalAnswers });
  return createHash("sha256").update(payload).digest("hex");
}
