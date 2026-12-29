/**
 * Automatic tagging of wardrobe photos (type, colors, a short name) with Claude Haiku:
 * a simple vision task, so the cheap model (user decision 2026-12-21). Server-side only.
 * Tests and local E2E use createFakeClothingTagger(); deployed backends refuse the fake.
 */
import Anthropic from "@anthropic-ai/sdk";
import { AiBudgetExhausted, guarded, type SpendGuard } from "./spend-guard.js";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import sharp from "sharp";
import { z } from "zod";
import {
  CATEGORIES,
  COLORS,
  isAccessoryName,
  isBlazerName,
  isJacketName,
  isScarfName,
  isTrenchCoatName,
  MAX_ITEM_COLORS,
  MAX_ITEM_NAME,
  type Category,
  type Color,
} from "../domain/wardrobe.js";
import { safeErrorSummary } from "../log.js";
import { CLOTHING_TAGGING_SYSTEM, CLOTHING_TAGGING_USER, TAGGING_PROMPT_VERSION } from "./prompts/clothing-tagging.js";

/** Verified 2026-12-21 against Anthropic's models overview: images + structured outputs. */
export const TAGGING_MODEL = "claude-haiku-5-5";
const MAX_OUTPUT_TOKENS = 1500;

const taggingOutput = z.object({
  is_clothing: z.boolean(),
  category: z.enum(CATEGORIES),
  colors: z.array(z.enum(COLORS)),
  name: z.string(),
});

export type ClothingTags = { category: Category; colors: Color[]; name: string };
/** "unrecognized": billed but unusable (not clothing, refused, cut off). Never refunded. */
export type TagResult = { kind: "tags"; tags: ClothingTags } | { kind: "unrecognized" };

/** No answer came back (nothing billed): the only case where the slot is refunded. */
export class TaggingUnavailable extends Error {}

export interface ClothingTagger {
  tag(image: Buffer): Promise<TagResult>;
}

/**
 * Keeps only what SOLA can store: known colors, no duplicates, a trimmed name. Watches,
 * bracelets, rings, necklaces/chains and hats/caps always get the "accessory" type; scarves,
 * shawls and wraps the "scarf" type; trench coats "trench_coat", blazers "blazer" and jackets
 * "jacket", whatever type the model picked (checked in that order). Only AI suggestions pass
 * through here: a student's own edit (PATCH /api/wardrobe/:id) is saved exactly as she chose it.
 */
export function cleanTags(out: z.infer<typeof taggingOutput>): ClothingTags {
  const colors = [...new Set(out.colors)].slice(0, MAX_ITEM_COLORS);
  const name = out.name.trim().replace(/\s+/g, " ").slice(0, MAX_ITEM_NAME);
  const category: Category = isAccessoryName(name)
    ? "accessory"
    : isScarfName(name)
      ? "scarf"
      : isTrenchCoatName(name)
        ? "trench_coat"
        : isBlazerName(name)
          ? "blazer"
          : isJacketName(name)
            ? "jacket"
            : out.category;
  return { category, colors, name };
}

export function createClaudeClothingTagger(
  apiKey: string,
  {
    log = console.error,
    fetch,
    spend,
  }: { log?: (msg: string) => void; fetch?: typeof globalThis.fetch; spend?: SpendGuard } = {},
): ClothingTagger {
  const client = new Anthropic({ apiKey, timeout: 30_000, maxRetries: 1, ...(fetch ? { fetch } : {}) });
  return {
    async tag(image) {
      let res;
      try {
        const params = {
          model: TAGGING_MODEL,
          max_tokens: MAX_OUTPUT_TOKENS,
          system: CLOTHING_TAGGING_SYSTEM,
          output_config: { effort: "low" as const, format: zodOutputFormat(taggingOutput) },
          messages: [
            {
              role: "user" as const,
              content: [
                { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: image.toString("base64") } },
                { type: "text" as const, text: CLOTHING_TAGGING_USER },
              ],
            },
          ],
        };
        res = await guarded(spend, params, () => client.messages.create(params));
      } catch (err) {
        if (err instanceof AiBudgetExhausted) throw err;
        log(`[ai] clothing tagging failed: ${safeErrorSummary(err)}`);
        throw new TaggingUnavailable("request failed");
      }
      log(`[ai] clothing tagged (${TAGGING_PROMPT_VERSION}): stop=${res.stop_reason} in=${res.usage.input_tokens} out=${res.usage.output_tokens}`);
      if (res.stop_reason !== "end_turn") return { kind: "unrecognized" };
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return { kind: "unrecognized" };
      }
      const out = taggingOutput.safeParse(json);
      if (!out.success || !out.data.is_clothing) return { kind: "unrecognized" };
      const tags = cleanTags(out.data);
      return tags.colors.length && tags.name ? { kind: "tags", tags } : { kind: "unrecognized" };
    },
  };
}

/**
 * Local/tests only, never a network call. Deterministic: the type follows the photo's
 * dominant color, so tests (which run in parallel against one backend) control the result.
 */
const FAKE_BY_COLOR: { rgb: [number, number, number]; category: Category; color: Color; name: string }[] = [
  { rgb: [243, 237, 226], category: "top", color: "cream", name: "Cream knit sweater" },
  { rgb: [54, 57, 59], category: "bottom", color: "dark-grey", name: "Charcoal wide-leg trousers" },
  { rgb: [31, 30, 29], category: "shoes", color: "black", name: "Black loafers" },
  { rgb: [233, 220, 195], category: "dress", color: "beige", name: "Champagne slip dress" },
  { rgb: [200, 162, 122], category: "trench_coat", color: "camel", name: "Camel trench coat" },
  { rgb: [107, 74, 51], category: "bag", color: "brown", name: "Brown leather tote" },
  { rgb: [201, 164, 92], category: "accessory", color: "gold", name: "Gold hoop earrings" },
];

export function createFakeClothingTagger(): ClothingTagger & { calls: number } {
  const fake = {
    calls: 0,
    async tag(image: Buffer): Promise<TagResult> {
      fake.calls += 1;
      const { channels } = await sharp(image).stats();
      const mean = channels.slice(0, 3).map((c) => c.mean);
      const dist = (rgb: number[]) => rgb.reduce((d, v, i) => d + (v - mean[i]) ** 2, 0);
      const pick = FAKE_BY_COLOR.reduce((best, x) => (dist(x.rgb) < dist(best.rgb) ? x : best));
      return { kind: "tags", tags: { category: pick.category, colors: [pick.color], name: pick.name } };
    },
  };
  return fake;
}
