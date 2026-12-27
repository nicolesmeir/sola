/**
 * Outfit rules (CLAUDE.md hard constraint: never recommend an item the student doesn't own).
 * Every outfit from the AI passes validateOutfits() before it's saved or shown.
 */
import { clampText } from "./text.js";
import type { Category } from "./wardrobe.js";

export const MAX_OUTFITS = 3;
export const MIN_OUTFIT_ITEMS = 2;
export const MAX_OUTFIT_ITEMS = 7;
export const MAX_REQUEST_LENGTH = 500;
/** Explanations are asked for at ~220 characters; anything longer ends at a sentence or word. */
export const MAX_EXPLANATION = 300;

/** Spending safeguard: outfit requests per student per UTC day. */
export const USER_DAILY_OUTFIT_REQUESTS = 8;

export type ProposedOutfit = { title: string; item_ids: string[]; explanation: string };
export type ValidOutfit = { title: string; itemIds: string[]; explanation: string };

/**
 * Keeps only outfits made entirely of the student's own pieces, each wearable on its own:
 * a top and a bottom, or a dress; shoes whenever she owns shoes; no piece twice. Identical
 * outfits are dropped. At most `max` (1–3).
 */
export function validateOutfits(
  proposed: readonly ProposedOutfit[],
  owned: ReadonlyMap<string, Category | null>,
  max = MAX_OUTFITS,
): { outfits: ValidOutfit[]; dropped: number } {
  const ownsShoes = [...owned.values()].includes("shoes");
  const seen = new Set<string>();
  const outfits: ValidOutfit[] = [];
  for (const o of proposed) {
    const ids = [...new Set(o.item_ids)];
    if (ids.length !== o.item_ids.length || ids.length < MIN_OUTFIT_ITEMS || ids.length > MAX_OUTFIT_ITEMS) continue;
    if (!ids.every((id) => owned.has(id) && owned.get(id) !== null)) continue;
    const cats = ids.map((id) => owned.get(id)!);
    const complete = cats.includes("dress") || (cats.includes("top") && cats.includes("bottom"));
    if (!complete || (ownsShoes && !cats.includes("shoes"))) continue;
    const key = [...ids].sort().join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    outfits.push({
      title: clampText(o.title, 60).replace(/…$/, "") || "Your look",
      itemIds: ids,
      explanation: clampText(o.explanation, MAX_EXPLANATION),
    });
    if (outfits.length >= max) break;
  }
  return { outfits, dropped: proposed.length - outfits.length };
}

/** How many outfits the student asked for (1–3), defaulting to 2. */
export function requestedCount(text: string): number {
  const t = text.toLowerCase();
  if (/\b(3|three|several|a few|options)\b/.test(t)) return 3;
  if (/\b(2|two|couple)\b/.test(t)) return 2;
  if (/\b(1|one|an outfit|a look|single)\b/.test(t)) return 1;
  return 2;
}
