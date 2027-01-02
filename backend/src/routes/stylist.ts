/**
 * The AI stylist (PR F): outfits from the student's own wardrobe, her style and the weather.
 *
 * Mounted behind requireTrustedOrigin + requireUser; the user id always comes from the
 * session, and the agent's tools only see that student's data. Every outfit is validated
 * against her wardrobe before it's saved or shown. Safeguards as for style analysis: one AI
 * request at a time per student, per-student + global daily limits reserved atomically,
 * refund only when no answer came back, separate test counters for the fake AI.
 */
import { Hono } from "hono";
import { z } from "zod";
import { AiBudgetExhausted } from "../ai/spend-guard.js";
import { StylistUnavailable, type Stylist } from "../ai/stylist/agent.js";
import type { StylistItem } from "../ai/stylist/tools.js";
import {
  acquireAnalysisLock,
  aiCallsToday,
  refundAiCall,
  releaseAnalysisLock,
  reserveAiCall,
  type TxDb,
  type Usage,
} from "../db/repos/ai-usage.js";
import { recordEvent } from "../db/repos/events.js";
import { getStyleState } from "../db/repos/inspiration.js";
import { createRequest, finishRequest, saveOutfits, selectOutfit } from "../db/repos/outfits.js";
import { getLocation, getProfile, setLocation } from "../db/repos/profiles.js";
import { listItems } from "../db/repos/wardrobe.js";
import { MAX_EXPLANATION, MAX_REQUEST_LENGTH, USER_DAILY_OUTFIT_REQUESTS, validateOutfits } from "../domain/outfits.js";
import { styleInputHash } from "../domain/style-summary.js";
import { todayAndRequestsLeft } from "../domain/stylist-status.js";
import { clampText } from "../domain/text.js";
import { missingForOutfits, type Category } from "../domain/wardrobe.js";
import { safeErrorSummary } from "../log.js";
import type { PhotoStorage } from "../storage/photos.js";
import { todayForecast, type WeatherClient } from "../weather/weather.js";

export type StylistDeps = {
  db: TxDb;
  storage: PhotoStorage;
  /** null when no API key is configured: the stylist is off and says so. */
  stylist: Stylist | null;
  weather: WeatherClient;
  outfitGlobalDailyLimit: number;
  aiTestCounters: boolean;
};

type Env = { Variables: { user: { id: string; name: string; email: string } } };

export const STYLIST_COPY = {
  notReady: "Finish your style setup first, then I can style you from your wardrobe.",
  empty: "Tell me about your day, mood or occasion.",
  off: "SOLA's stylist isn't switched on yet, so I can't create outfits right now. Your wardrobe and style are saved and ready for when it is.",
  running: "I'm still working on your last request.",
  userLimit: `You've reached today's ${USER_DAILY_OUTFIT_REQUESTS} outfit requests. Please come back tomorrow.`,
  globalLimit: "SOLA has reached today's outfit limit. Please come back tomorrow.",
  unavailable: "I couldn't put together outfits right now. Please try again in a moment.",
  // Money-related refusals (SOLA's cap or Anthropic's limit): the reason stays in the logs.
  budget: "SOLA's AI stylist is temporarily unavailable. Your wardrobe and style preferences are safely saved. Please try again later.",
  refused: "I can't help with that request, but I'd love to style you for your day.",
  noValid: "I couldn't put together a complete look from your wardrobe for that. Try describing it differently, or add a few more pieces.",
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const requestSchema = z.strictObject({ message: z.string().trim().min(1).max(MAX_REQUEST_LENGTH) });
const locationSchema = z.union([
  z.strictObject({
    city: z.string().trim().min(1).max(120),
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
  }),
  z.strictObject({ clear: z.literal(true) }),
]);

const today = () => new Date().toISOString().slice(0, 10);

/** Turns the wardrobe's missing pieces into a friendly sentence. */
function missingMessage(missing: readonly Category[]): string {
  const words: Record<Category, string> = { top: "a top", bottom: "a bottom", dress: "a dress", outerwear: "a jacket or coat", trench_coat: "a trench coat", blazer: "a blazer", jacket: "a jacket", shoes: "shoes", bag: "a bag", accessory: "an accessory", scarf: "a scarf" };
  const list = missing.map((m) => words[m]);
  const joined = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0];
  return `To complete your outfits I need ${joined} in your wardrobe. Add them in My Wardrobe and ask me again.`;
}

export function stylistRoutes({ db, storage, stylist, weather, outfitGlobalDailyLimit, aiTestCounters }: StylistDeps) {
  const app = new Hono<Env>();
  const usage: Usage = { feature: "outfits", test: aiTestCounters };
  const requestsLeft = async (userId: string) => Math.max(0, USER_DAILY_OUTFIT_REQUESTS - (await aiCallsToday(db, userId, usage)));

  app.get("/api/stylist", async (c) => {
    const userId = c.get("user").id;
    const items = await listItems(db, userId);
    const location = await getLocation(db, userId);
    // Today's weather for her own saved city (or null; Open-Meteo only, no AI call) and her
    // remaining requests, looked up at the same time so the weather never delays the page.
    const lookups = await todayAndRequestsLeft({
      today: () => todayForecast(weather, location),
      requestsLeft: () => requestsLeft(userId),
    });
    return c.json({
      available: stylist !== null,
      location,
      today: lookups.today,
      requestsLeft: lookups.requestsLeft,
      missingForOutfits: missingForOutfits(items.map((i) => i.category)),
    });
  });

  /** City search for weather (Open-Meteo geocoding). */
  app.get("/api/weather/places", async (c) => {
    const q = (c.req.query("q") ?? "").trim().slice(0, 80);
    if (q.length < 2) return c.json({ places: [] });
    try {
      return c.json({ places: await weather.searchPlaces(q) });
    } catch (err) {
      console.error(`[weather] place search failed: ${safeErrorSummary(err)}`);
      return c.json({ error: "City search isn't available right now." }, 503);
    }
  });

  app.put("/api/profile/location", async (c) => {
    const parsed = locationSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Please choose a city from the list." }, 400);
    const loc = "clear" in parsed.data ? null : parsed.data;
    await setLocation(db, c.get("user").id, loc);
    return c.json({ location: loc, today: await todayForecast(weather, loc) });
  });

  app.post("/api/stylist/outfits", async (c) => {
    const userId = c.get("user").id;
    if ((await getProfile(db, userId))?.onboardingStep !== "done") return c.json({ error: STYLIST_COPY.notReady }, 409);
    const parsed = requestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: STYLIST_COPY.empty }, 400);
    const text = parsed.data.message;

    const items = (await listItems(db, userId)).filter((i) => i.category !== null);
    // No AI call (and no cost) when the wardrobe can't make a complete outfit.
    const missing = missingForOutfits(items.map((i) => i.category));
    if (missing.length) {
      const requestId = await createRequest(db, userId, text);
      await finishRequest(db, userId, requestId, "insufficient");
      await recordEvent(db, userId, "outfit_request_failure", { request_id: requestId, reason: "wardrobe" });
      return c.json({ kind: "insufficient", message: missingMessage(missing), missing, requestsLeft: await requestsLeft(userId) });
    }
    if (!stylist) return c.json({ error: STYLIST_COPY.off, off: true }, 503);

    const lock = await acquireAnalysisLock(db, userId);
    if (!lock) return c.json({ error: STYLIST_COPY.running }, 409);
    try {
      const slot = await reserveAiCall(db, userId, { user: USER_DAILY_OUTFIT_REQUESTS, global: outfitGlobalDailyLimit }, usage);
      if (!slot.ok) return c.json({ error: slot.limit === "user" ? STYLIST_COPY.userLimit : STYLIST_COPY.globalLimit, requestsLeft: 0 }, 429);

      const requestId = await createRequest(db, userId, text);
      const fail = async (status: number, error: string, reason: string) => {
        await finishRequest(db, userId, requestId, "error");
        await recordEvent(db, userId, "outfit_request_failure", { request_id: requestId, reason });
        return c.json({ error, requestsLeft: await requestsLeft(userId) }, status as 422 | 502 | 503);
      };

      const style = await getStyleState(db, userId);
      const stylistItems: StylistItem[] = items.map((i) => ({ id: i.id, name: i.name, category: i.category!, colors: i.colors }));
      let result;
      try {
        result = await stylist.style(text, {
          items: stylistItems,
          style: {
            answers: style?.questionnaire ?? {},
            summary: style?.summary ?? null,
            summaryUpToDate: !!style?.summary && style.summaryHash === styleInputHash(style.analyzed, style.questionnaire),
          },
          location: await getLocation(db, userId),
          weather,
          today: today(),
        });
      } catch (err) {
        await refundAiCall(db, userId, slot.day, usage); // no answer came back: nothing billed
        if (err instanceof AiBudgetExhausted) return fail(503, STYLIST_COPY.budget, "budget");
        if (!(err instanceof StylistUnavailable)) console.error(`[ai] stylist failed: ${safeErrorSummary(err)}`);
        return fail(503, STYLIST_COPY.unavailable, "unavailable");
      }
      if (result.kind === "refused") return fail(422, STYLIST_COPY.refused, "refused");
      if (result.kind === "unusable") {
        console.error(`[ai] stylist answer unusable: ${result.reason}`);
        return fail(502, STYLIST_COPY.unavailable, "unusable");
      }

      const owned = new Map(items.map((i) => [i.id, i.category]));
      const { outfits, dropped } = validateOutfits(result.answer.outfits, owned);
      if (dropped) console.error(`[ai] stylist: dropped ${dropped} outfit(s) that failed validation`);
      if (!outfits.length) {
        if (result.answer.outfits.length) return fail(502, STYLIST_COPY.noValid, "invalid");
        // The stylist itself said the wardrobe can't do it.
        await finishRequest(db, userId, requestId, "insufficient", result.weather);
        await recordEvent(db, userId, "outfit_request_failure", { request_id: requestId, reason: "wardrobe" });
        const msg = result.answer.missing.length ? missingMessage(result.answer.missing) : clampText(result.answer.message, MAX_EXPLANATION);
        return c.json({ kind: "insufficient", message: msg, missing: result.answer.missing, requestsLeft: await requestsLeft(userId) });
      }

      const saved = await saveOutfits(db, userId, requestId, outfits);
      await finishRequest(db, userId, requestId, "success", result.weather);
      await recordEvent(db, userId, "outfit_request_success", { request_id: requestId, outfits: saved.length });
      const byId = new Map(items.map((i) => [i.id, i]));
      return c.json({
        kind: "outfits",
        requestId,
        message: clampText(result.answer.message, MAX_EXPLANATION),
        weather: result.weather,
        requestsLeft: await requestsLeft(userId),
        outfits: await Promise.all(
          saved.map(async (o) => ({
            id: o.id,
            title: o.title,
            explanation: o.explanation,
            items: await Promise.all(
              o.itemIds.map(async (id) => {
                const it = byId.get(id)!;
                return { id, name: it.name, category: it.category, url: await storage.displayUrl(it.imagePath) };
              }),
            ),
          })),
        ),
      });
    } finally {
      await releaseAnalysisLock(db, userId, lock).catch((err) => console.error(`[ai] lock release failed: ${safeErrorSummary(err)}`));
    }
  });

  /** "Select outfit": the student is wearing this one (pilot metric: request → selection time). */
  app.post("/api/outfits/:id/select", async (c) => {
    const userId = c.get("user").id;
    const id = c.req.param("id");
    if (!UUID.test(id)) return c.json({ error: "Outfit not found" }, 404);
    const picked = await selectOutfit(db, userId, id);
    if (!picked) return c.json({ error: "Outfit not found" }, 404);
    await recordEvent(db, userId, "outfit_selected", {
      outfit_id: id,
      request_id: picked.requestId,
      seconds_since_request: picked.seconds,
    });
    return c.json({ ok: true });
  });

  return app;
}
