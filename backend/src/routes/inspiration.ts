/**
 * Onboarding step 2: inspiration photos + AI style analysis (PRD §4.2).
 *
 * Mounted behind requireTrustedOrigin + requireUser; the user id always comes from the
 * session. Spending safeguards, in the order the analyze route applies them:
 *   1. unchanged photos + answers → return the saved summary (no Claude call, no slot);
 *   2. one analysis at a time per student (row lock);
 *   3. per-student and global daily limits, reserved atomically before the call;
 *   4. the slot is refunded only after a technical failure.
 */
import { Hono, type Context } from "hono";
import type { StyleAnalyzer } from "../ai/style-analyzer.js";
import { StyleAnalysisUnavailable } from "../ai/style-analyzer.js";
import { AiBudgetExhausted } from "../ai/spend-guard.js";
import {
  acquireAnalysisLock,
  aiCallsToday,
  refundAiCall,
  releaseAnalysisLock,
  reserveAiCall,
  type TxDb,
  type Usage,
} from "../db/repos/ai-usage.js";
import {
  addInspirationPhoto,
  getStyleState,
  removeInspirationPhoto,
  saveStyleSummary,
  setAnalysisSelection,
  type StyleState,
} from "../db/repos/inspiration.js";
import { advanceOnboarding, getProfile } from "../db/repos/profiles.js";
import { ONBOARDING_ORDER } from "../domain/onboarding.js";
import {
  MAX_INSPIRATION_PHOTOS,
  MIN_INSPIRATION_PHOTOS,
  mustChooseLooks,
  styleInputHash,
  USER_DAILY_ANALYSES,
} from "../domain/style-summary.js";
import { forAnalysis, ImageRejected, normalizeUpload } from "../images/normalize.js";
import { safeErrorSummary } from "../log.js";
import { isOwnInspirationKey, newInspirationKey, type PhotoStorage } from "../storage/photos.js";

export type InspirationDeps = {
  db: TxDb;
  storage: PhotoStorage;
  /** null when no API key is configured: analysis is switched off (503). */
  analyzer: StyleAnalyzer | null;
  aiGlobalDailyLimit: number;
  /** True with the fake AI: its calls are counted apart from live students' (test: scopes). */
  aiTestCounters: boolean;
};

type Env = { Variables: { user: { id: string; name: string; email: string } } };

export const COPY = {
  tooFew: `Add at least ${MIN_INSPIRATION_PHOTOS} looks so SOLA can see your style.`,
  chooseMore: `Choose at least ${MIN_INSPIRATION_PHOTOS} looks for the analysis so SOLA can see your style.`,
  badSelection: `Choose up to ${MAX_INSPIRATION_PHOTOS} of your own looks for the analysis.`,
  noChoice: "All your looks are already in the analysis.",
  full: `You can add up to ${MAX_INSPIRATION_PHOTOS} looks. Remove one to add another.`,
  userLimit: `You've used today's ${USER_DAILY_ANALYSES} style analyses. Please try again tomorrow.`,
  globalLimit: "SOLA has reached today's style analysis limit. Please try again tomorrow.",
  running: "Your style analysis is already running.",
  off: "Style analysis isn't switched on yet. Please try again later.",
  unavailable: "SOLA couldn't analyze your looks right now. Please try again in a moment.",
  // Money-related refusals (SOLA's cap or Anthropic's limit): the reason stays in the logs.
  budget: "SOLA's style analysis is temporarily unavailable. Your looks and style preferences are safely saved. Please try again later.",
  refused: "SOLA couldn't analyze these photos. Please try different outfit photos.",
  analyzeFirst: "Analyze your looks first, or continue without analysis for now.",
  wrongStep: "Finish the style questionnaire first.",
} as const;

export function inspirationRoutes({ db, storage, analyzer, aiGlobalDailyLimit, aiTestCounters }: InspirationDeps) {
  const app = new Hono<Env>();
  const usage: Usage = { feature: "analysis", test: aiTestCounters };

  /** Step 2 opens after the questionnaire (step ≥ inspiration). */
  async function reachedInspiration(userId: string) {
    const profile = await getProfile(db, userId);
    return !!profile && ONBOARDING_ORDER.indexOf(profile.onboardingStep) >= ONBOARDING_ORDER.indexOf("inspiration");
  }

  // The analysis depends on the analyzed looks and the answers.
  const isCurrent = (s: StyleState) => !!s.summary && s.summaryHash === styleInputHash(s.analyzed, s.questionnaire);
  const analysesLeft = async (userId: string) => Math.max(0, USER_DAILY_ANALYSES - (await aiCallsToday(db, userId, usage)));

  async function view(c: Context<Env>, s: StyleState) {
    const userId = c.get("user").id;
    const photos = await Promise.all(s.photos.map(async (key) => ({ key, url: await storage.displayUrl(key) })));
    return {
      photos,
      /** Onboarding: only a summary of the current photos and answers counts. */
      summary: isCurrent(s) ? s.summary : null,
      /** My Style: the latest saved analysis, even when photos or answers changed since. */
      latest: s.summary ? { summary: s.summary, upToDate: isCurrent(s), analyzedAt: s.summaryAt } : null,
      /** Keys of the looks the AI analyzes (gallery order): all of them, unless she must choose. */
      analyzed: s.analyzed,
      /** True only for a student with more than 8 looks from before the 3–8 limit: she picks 8. */
      mustChoose: mustChooseLooks(s.photos),
      analysesLeft: await analysesLeft(userId),
      limits: { min: MIN_INSPIRATION_PHOTOS, max: MAX_INSPIRATION_PHOTOS },
      /** false when no API key is configured: the page says so honestly. */
      analysisAvailable: analyzer !== null,
    };
  }

  app.get("/api/inspiration", async (c) => {
    const s = await getStyleState(db, c.get("user").id);
    if (!s) return c.json({ error: "Profile not found" }, 404);
    return c.json(await view(c, s));
  });

  /** One photo per request (multipart field "photo"). Re-encoded before it's stored. */
  app.post("/api/inspiration", async (c) => {
    const userId = c.get("user").id;
    if (!(await reachedInspiration(userId))) return c.json({ error: COPY.wrongStep }, 409);
    const before = await getStyleState(db, userId);
    if (!before) return c.json({ error: "Profile not found" }, 404);
    if (before.photos.length >= MAX_INSPIRATION_PHOTOS) return c.json({ error: COPY.full }, 409);

    let file: unknown;
    try {
      file = (await c.req.parseBody())["photo"];
    } catch {
      return c.json({ error: "Please choose a photo to upload." }, 400);
    }
    if (!(file instanceof File)) return c.json({ error: "Please choose a photo to upload." }, 400);

    let jpeg: Buffer;
    try {
      jpeg = await normalizeUpload(new Uint8Array(await file.arrayBuffer()));
    } catch (err) {
      if (err instanceof ImageRejected) return c.json({ error: err.message }, 400);
      throw err;
    }

    const key = newInspirationKey(userId);
    await storage.put(key, jpeg);
    if (!(await addInspirationPhoto(db, userId, key, MAX_INSPIRATION_PHOTOS))) {
      await storage.delete(key).catch(() => {}); // lost a race for the last slot
      return c.json({ error: COPY.full }, 409);
    }
    const after = await getStyleState(db, userId);
    return c.json(
      { key, url: await storage.displayUrl(key), upToDate: after ? isCurrent(after) : false },
      201,
    );
  });

  /**
   * Only for a student who still has more than 8 looks from before the 3–8 limit: which 8 the
   * AI analyzes. Body: { keys: string[] }. Nothing is deleted. With 8 or fewer, every look is
   * analyzed and there is nothing to choose (409).
   */
  app.put("/api/inspiration/selection", async (c) => {
    const userId = c.get("user").id;
    const before = await getStyleState(db, userId);
    if (!before) return c.json({ error: "Profile not found" }, 404);
    if (!mustChooseLooks(before.photos)) return c.json({ error: COPY.noChoice }, 409);
    const body = (await c.req.json().catch(() => null)) as { keys?: unknown } | null;
    const keys = body?.keys;
    const valid =
      Array.isArray(keys) && keys.length <= MAX_INSPIRATION_PHOTOS && keys.every((k) => isOwnInspirationKey(userId, k));
    if (!valid || !(await setAnalysisSelection(db, userId, keys as string[], MAX_INSPIRATION_PHOTOS))) {
      return c.json({ error: COPY.badSelection }, 400);
    }
    const s = await getStyleState(db, userId);
    return c.json({ analyzed: s?.analyzed ?? [], mustChoose: s ? mustChooseLooks(s.photos) : false, upToDate: s ? isCurrent(s) : false });
  });

  app.delete("/api/inspiration", async (c) => {
    const userId = c.get("user").id;
    const body = (await c.req.json().catch(() => null)) as { key?: unknown } | null;
    const key = body?.key;
    // Only a key in the student's own folder that's also in her list can be removed.
    if (!isOwnInspirationKey(userId, key) || !(await removeInspirationPhoto(db, userId, key))) {
      return c.json({ error: "Photo not found" }, 404);
    }
    await storage.delete(key).catch((err) => console.error(`[storage] delete failed: ${safeErrorSummary(err)}`));
    // Whether the saved analysis still matches (e.g. back to the analyzed looks after a delete),
    // and, for a student who had more than 8, the looks analyzed now.
    const after = await getStyleState(db, userId);
    return c.json({
      ok: true,
      upToDate: after ? isCurrent(after) : false,
      analyzed: after?.analyzed ?? [],
      mustChoose: after ? mustChooseLooks(after.photos) : false,
    });
  });

  app.post("/api/onboarding/inspiration/analyze", async (c) => {
    const userId = c.get("user").id;
    if (!(await reachedInspiration(userId))) return c.json({ error: COPY.wrongStep }, 409);
    const s = await getStyleState(db, userId);
    if (!s) return c.json({ error: "Profile not found" }, 404);
    if (s.analyzed.length < MIN_INSPIRATION_PHOTOS) {
      return c.json({ error: mustChooseLooks(s.photos) ? COPY.chooseMore : COPY.tooFew }, 400);
    }

    // 1. Nothing changed since the last analysis: reuse it. No Claude call, no slot used.
    if (isCurrent(s)) return c.json({ summary: s.summary, reused: true, analysesLeft: await analysesLeft(userId) });
    if (!analyzer) return c.json({ error: COPY.off }, 503);

    // 2. One at a time.
    const lock = await acquireAnalysisLock(db, userId);
    if (!lock) return c.json({ error: COPY.running }, 409);
    try {
      // 3. Daily limits, reserved before any cost is incurred.
      const slot = await reserveAiCall(db, userId, { user: USER_DAILY_ANALYSES, global: aiGlobalDailyLimit }, usage);
      if (!slot.ok) {
        return c.json({ error: slot.limit === "user" ? COPY.userLimit : COPY.globalLimit, analysesLeft: 0 }, 429);
      }

      let result;
      try {
        // The analyzed looks (3–8) are sent to Claude.
        const images = await Promise.all(s.analyzed.map(async (key) => forAnalysis(await storage.get(key))));
        result = await analyzer.analyze({ images, answers: s.questionnaire });
      } catch (err) {
        // 4. No answer came back (nothing billed): the student keeps her analysis for today.
        await refundAiCall(db, userId, slot.day, usage);
        if (err instanceof AiBudgetExhausted) return c.json({ error: COPY.budget, analysesLeft: await analysesLeft(userId) }, 503);
        if (!(err instanceof StyleAnalysisUnavailable)) console.error(`[ai] style analysis failed: ${safeErrorSummary(err)}`);
        return c.json({ error: COPY.unavailable, analysesLeft: await analysesLeft(userId) }, 503);
      }

      // Billed answers SOLA can't use count like real ones: no refund, so they can't be
      // repeated for free (security review, PR C).
      if (result.kind === "refused") {
        return c.json({ error: COPY.refused, analysesLeft: await analysesLeft(userId) }, 422);
      }
      if (result.kind === "unusable") {
        console.error(`[ai] style analysis unusable: ${result.reason}`);
        return c.json({ error: COPY.unavailable, analysesLeft: await analysesLeft(userId) }, 502);
      }
      await saveStyleSummary(db, userId, result.summary, styleInputHash(s.analyzed, s.questionnaire));
      return c.json({ summary: result.summary, reused: false, analysesLeft: await analysesLeft(userId) });
    } finally {
      await releaseAnalysisLock(db, userId, lock).catch((err) =>
        console.error(`[ai] lock release failed: ${safeErrorSummary(err)}`),
      );
    }
  });

  /**
   * Finishes step 2 and moves on to the wardrobe step: with a summary of the current photos,
   * or with { skipAnalysis: true } ("Continue without analysis for now"; the student can
   * analyze later, and outfits then use her questionnaire answers alone).
   */
  app.post("/api/onboarding/inspiration/complete", async (c) => {
    const userId = c.get("user").id;
    if (!(await reachedInspiration(userId))) return c.json({ error: COPY.wrongStep }, 409);
    const body = (await c.req.json().catch(() => null)) as { skipAnalysis?: unknown } | null;
    const s = await getStyleState(db, userId);
    if (!s) return c.json({ error: "Profile not found" }, 404);
    if (body?.skipAnalysis !== true && !isCurrent(s)) return c.json({ error: COPY.analyzeFirst }, 409);
    const step = await advanceOnboarding(db, userId, "wardrobe");
    return c.json({ step });
  });

  return app;
}
