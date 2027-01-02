/**
 * Onboarding step 3 + My Wardrobe: photograph pieces, AI suggests type/colors/name, the
 * student can always edit or delete. Then onboarding step 4 (review) finishes onboarding.
 *
 * Mounted behind requireTrustedOrigin + requireUser; the user id always comes from the
 * session. AI tagging is optional: with no API key, over the daily limit, or when the photo
 * isn't recognized, the piece is still saved and the student picks its type herself.
 */
import { Hono } from "hono";
import { z } from "zod";
import type { ClothingTagger, ClothingTags } from "../ai/clothing-tagger.js";
import { TaggingUnavailable } from "../ai/clothing-tagger.js";
import { AiBudgetExhausted } from "../ai/spend-guard.js";
import { refundAiCall, reserveAiCall, type TxDb, type Usage } from "../db/repos/ai-usage.js";
import { recordEvent } from "../db/repos/events.js";
import { advanceOnboarding, getProfile } from "../db/repos/profiles.js";
import { addItem, countItems, deleteItem, DuplicatePhoto, hasPhoto, listItems, updateItem, type WardrobeItem } from "../db/repos/wardrobe.js";
import { ONBOARDING_ORDER, type OnboardingStep } from "../domain/onboarding.js";
import { DUPLICATE_PHOTO, photoSha256 } from "../domain/photo-hash.js";
import {
  CATEGORIES,
  COLORS,
  GOAL_WARDROBE_ITEMS,
  MAX_ITEM_COLORS,
  MAX_ITEM_NAME,
  MAX_WARDROBE_ITEMS,
  MIN_WARDROBE_ITEMS,
  missingForOutfits,
  USER_DAILY_TAGS,
} from "../domain/wardrobe.js";
import { forAnalysis, ImageRejected, normalizeUpload } from "../images/normalize.js";
import { safeErrorSummary } from "../log.js";
import { newPhotoKey, type PhotoStorage } from "../storage/photos.js";

export type WardrobeDeps = {
  db: TxDb;
  storage: PhotoStorage;
  /** null when no API key is configured: students tag their pieces themselves. */
  tagger: ClothingTagger | null;
  tagGlobalDailyLimit: number;
  aiTestCounters: boolean;
};

type Env = { Variables: { user: { id: string; name: string; email: string } } };

export const WARDROBE_COPY = {
  wrongStep: "Finish your style setup steps first.",
  full: `Your wardrobe can hold up to ${MAX_WARDROBE_ITEMS} pieces. Remove one to add another.`,
  notFound: "Item not found",
  tooFew: `Add at least ${MIN_WARDROBE_ITEMS} pieces with a type so SOLA can style you.`,
  invalid: "Please choose a type, 1 to 3 colors and a short name.",
  duplicate: "This photo is already in My Wardrobe.",
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const patchSchema = z
  .strictObject({
    category: z.enum(CATEGORIES),
    colors: z
      .array(z.enum(COLORS))
      .min(1)
      .max(MAX_ITEM_COLORS)
      .refine((c) => new Set(c).size === c.length),
    name: z.string().trim().max(MAX_ITEM_NAME),
  })
  .partial()
  .refine((p) => Object.keys(p).length > 0);

/**
 * How the AI tagging of an upload went (the page explains it to the student).
 * "paused" is a money-related refusal (SOLA's cap or Anthropic's limit, see the logs);
 * "unavailable" is a temporary technical failure. Both are refunded.
 */
export type Tagging = "tagged" | "off" | "limit" | "unrecognized" | "unavailable" | "paused";

export function wardrobeRoutes({ db, storage, tagger, tagGlobalDailyLimit, aiTestCounters }: WardrobeDeps) {
  const app = new Hono<Env>();
  const usage: Usage = { feature: "tagging", test: aiTestCounters };
  // Photos being added right now, as `${userId}:${sha256}` (in this process): a second identical
  // upload while the first is still running is refused at once, with no AI call and no file.
  // Only the same student and the same photo; the unique index is the final safeguard.
  const uploadsInFlight = new Set<string>();
  /** Removes the stored file of a refused upload. The log line carries no user, key or hash. */
  const cleanUp = (key: string) =>
    storage.delete(key).catch((err) => console.error(`[storage] cleanup after a refused upload failed: ${safeErrorSummary(err)}`));

  async function stepOf(userId: string): Promise<OnboardingStep | null> {
    return (await getProfile(db, userId))?.onboardingStep ?? null;
  }
  const reached = (step: OnboardingStep | null, needed: OnboardingStep) =>
    step !== null && ONBOARDING_ORDER.indexOf(step) >= ONBOARDING_ORDER.indexOf(needed);

  const view = async (item: WardrobeItem) => ({
    id: item.id,
    url: await storage.displayUrl(item.imagePath),
    name: item.name,
    category: item.category,
    colors: item.colors,
    aiTagged: item.aiTagged,
  });

  app.get("/api/wardrobe", async (c) => {
    const items = await listItems(db, c.get("user").id);
    return c.json({
      items: await Promise.all(items.map(view)),
      missingForOutfits: missingForOutfits(items.map((i) => i.category)),
      taggingAvailable: tagger !== null,
      limits: { min: MIN_WARDROBE_ITEMS, goal: GOAL_WARDROBE_ITEMS, max: MAX_WARDROBE_ITEMS },
    });
  });

  /** One piece per request (multipart field "photo"), re-encoded, then tagged if possible. */
  app.post("/api/wardrobe", async (c) => {
    const userId = c.get("user").id;
    if (!reached(await stepOf(userId), "wardrobe")) return c.json({ error: WARDROBE_COPY.wrongStep }, 409);
    if ((await countItems(db, userId)) >= MAX_WARDROBE_ITEMS) return c.json({ error: WARDROBE_COPY.full }, 409);

    let file: unknown;
    try {
      file = (await c.req.parseBody())["photo"];
    } catch {
      return c.json({ error: "Please choose a photo to upload." }, 400);
    }
    if (!(file instanceof File)) return c.json({ error: "Please choose a photo to upload." }, 400);

    // The same photo twice: refused before any re-encoding, AI tagging or storage (so it
    // costs nothing). Only her own pieces count, so two students never block each other.
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sha256 = photoSha256(bytes);
    if (await hasPhoto(db, userId, sha256)) return c.json({ error: WARDROBE_COPY.duplicate, code: DUPLICATE_PHOTO }, 409);

    const inFlight = `${userId}:${sha256}`;
    if (uploadsInFlight.has(inFlight)) return c.json({ error: WARDROBE_COPY.duplicate, code: DUPLICATE_PHOTO }, 409);
    uploadsInFlight.add(inFlight);
    try {
      let jpeg: Buffer;
      try {
        jpeg = await normalizeUpload(bytes);
      } catch (err) {
        if (err instanceof ImageRejected) return c.json({ error: err.message }, 400);
        throw err;
      }

      // AI tagging with the same safeguards as style analysis (daily limits, no refund for
      // billed answers). Any problem just means the student picks the type herself.
      let tags: ClothingTags | null = null;
      let tagging: Tagging = "off";
      let slotDay: string | null = null; // a reserved tag slot not yet refunded
      if (tagger) {
        const slot = await reserveAiCall(db, userId, { user: USER_DAILY_TAGS, global: tagGlobalDailyLimit }, usage);
        if (!slot.ok) tagging = "limit";
        else {
          slotDay = slot.day;
          try {
            const result = await tagger.tag(await forAnalysis(jpeg));
            if (result.kind === "tags") {
              tags = result.tags;
              tagging = "tagged";
            } else tagging = "unrecognized";
          } catch (err) {
            await refundAiCall(db, userId, slot.day, usage);
            slotDay = null;
            if (err instanceof AiBudgetExhausted) {
              console.error(`[ai] tagging paused: ${err.reason}`);
              tagging = "paused";
            } else {
              if (!(err instanceof TaggingUnavailable)) console.error(`[ai] tagging failed: ${safeErrorSummary(err)}`);
              tagging = "unavailable";
            }
          }
        }
      }

      const key = newPhotoKey("wardrobe", userId);
      try {
        await storage.put(key, jpeg);
      } catch (err) {
        await cleanUp(key); // in case a partial write was left behind
        throw err;
      }
      let item: WardrobeItem | null;
      try {
        item = await addItem(
          db,
          userId,
          { imagePath: key, category: tags?.category ?? null, colors: tags?.colors ?? [], name: tags?.name ?? "", aiTagged: tags !== null, photoSha256: sha256 },
          MAX_WARDROBE_ITEMS,
        );
      } catch (err) {
        await cleanUp(key);
        // Caught only by the database's unique index (e.g. another server process had it in
        // flight): one piece is kept, and this upload's tag slot is given back.
        if (err instanceof DuplicatePhoto) {
          if (slotDay) await refundAiCall(db, userId, slotDay, usage);
          return c.json({ error: WARDROBE_COPY.duplicate, code: DUPLICATE_PHOTO }, 409);
        }
        throw err;
      }
      if (!item) {
        await cleanUp(key);
        return c.json({ error: WARDROBE_COPY.full }, 409);
      }
      // Pilot metrics: onboarding uploads and setup time (first → 10th upload).
      await recordEvent(db, userId, "item_uploaded", { count: await countItems(db, userId), tagging });
      return c.json({ item: await view(item), tagging }, 201);
    } finally {
      // Always released, so a failure (bad image, tagging, storage or database) never blocks a retry.
      uploadsInFlight.delete(inFlight);
    }
  });

  app.patch("/api/wardrobe/:id", async (c) => {
    const id = c.req.param("id");
    if (!UUID.test(id)) return c.json({ error: WARDROBE_COPY.notFound }, 404);
    const parsed = patchSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: WARDROBE_COPY.invalid }, 400);
    const item = await updateItem(db, c.get("user").id, id, parsed.data);
    return item ? c.json({ item: await view(item) }) : c.json({ error: WARDROBE_COPY.notFound }, 404);
  });

  app.delete("/api/wardrobe/:id", async (c) => {
    const id = c.req.param("id");
    if (!UUID.test(id)) return c.json({ error: WARDROBE_COPY.notFound }, 404);
    const key = await deleteItem(db, c.get("user").id, id);
    if (!key) return c.json({ error: WARDROBE_COPY.notFound }, 404);
    await storage.delete(key).catch((err) => console.error(`[storage] delete failed: ${safeErrorSummary(err)}`));
    return c.json({ ok: true });
  });

  /** Step 3 → review, once at least MIN_WARDROBE_ITEMS pieces have a type. */
  app.post("/api/onboarding/wardrobe/complete", async (c) => {
    const userId = c.get("user").id;
    if (!reached(await stepOf(userId), "wardrobe")) return c.json({ error: WARDROBE_COPY.wrongStep }, 409);
    const typed = (await listItems(db, userId)).filter((i) => i.category !== null).length;
    if (typed < MIN_WARDROBE_ITEMS) return c.json({ error: WARDROBE_COPY.tooFew }, 409);
    return c.json({ step: await advanceOnboarding(db, userId, "review") });
  });

  /** Step 4 → done: onboarding finished, the stylist is unlocked. */
  app.post("/api/onboarding/review/complete", async (c) => {
    const userId = c.get("user").id;
    const before = await stepOf(userId);
    if (!reached(before, "review")) return c.json({ error: WARDROBE_COPY.wrongStep }, 409);
    const step = await advanceOnboarding(db, userId, "done");
    if (before !== "done") await recordEvent(db, userId, "onboarding_completed");
    return c.json({ step });
  });

  return app;
}
