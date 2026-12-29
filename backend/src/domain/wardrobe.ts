/** Clothing types SOLA styles with (matches clothing_items' check constraint). Mirrors frontend/src/lib/types.ts. */
export const CATEGORIES = ["top", "bottom", "dress", "outerwear", "trench_coat", "blazer", "jacket", "shoes", "bag", "accessory", "scarf"] as const;
export type Category = (typeof CATEGORIES)[number];

/**
 * Color names an item can have. A fixed list keeps AI tags and the student's own picks
 * consistent, so outfit generation can match colors. Mirrors frontend/src/lib/wardrobe/colors.ts.
 */
export const COLORS = [
  "black", "white", "cream", "beige", "camel", "brown", "light-grey", "dark-grey", "navy", "blue", "denim",
  "green", "olive", "red", "burgundy", "pink", "purple", "yellow", "orange", "gold", "silver", "multicolor",
] as const;
export type Color = (typeof COLORS)[number];

/**
 * Colors no longer offered but still valid on saved pieces: "grey" (split into light-grey and
 * dark-grey on 2026-12-28). Pieces keep them until the student changes them, saving one back
 * is allowed (so renaming an old grey piece still works), and the AI can no longer pick them.
 */
export const LEGACY_COLORS = ["grey"] as const;
/** Every color a saved piece may have: what's offered now plus the legacy ones. */
export const STORED_COLORS = [...COLORS, ...LEGACY_COLORS] as const;
export type StoredColor = (typeof STORED_COLORS)[number];

/**
 * Pieces that always belong under "accessory" (the ACCESSORY tab): watches, bracelets, rings,
 * necklaces and chains, and hats and caps. Matched on the last word of a piece's name only,
 * so "Cap-sleeve blouse" stays a top and "Chain-strap shoulder bag" stays a bag.
 */
export const ACCESSORY_NOUNS = new Set([
  "watch", "watches", "smartwatch", "smartwatches",
  "bracelet", "bracelets", "bangle", "bangles",
  "ring", "rings",
  "necklace", "necklaces", "chain", "chains", "pendant", "pendants", "choker", "chokers",
  "hat", "hats", "cap", "caps", "beanie", "beanies", "beret", "berets",
]);

/** True when the name's last word (e.g. "Gold chain necklace", "Black baseball cap") is an accessory noun. */
export function isAccessoryName(name: string): boolean {
  const words = name.toLowerCase().split(/[\s-]+/).map((w) => w.replace(/[^a-z]/g, "")).filter(Boolean);
  return words.length > 0 && ACCESSORY_NOUNS.has(words[words.length - 1]);
}

/**
 * Pieces that always belong under "scarf" (the SCARF tab): scarves, shawls, pashminas, snoods
 * and wraps. Same last-word rule as accessories, so "Wrap dress" stays a dress and
 * "Scarf-print blouse" stays a top.
 */
export const SCARF_NOUNS = new Set([
  "scarf", "scarves", "scarfs",
  "shawl", "shawls", "pashmina", "pashminas",
  "snood", "snoods", "wrap", "wraps",
]);

/** True when the name's last word (e.g. "Cream wool scarf", "Black pashmina") is a scarf noun. */
export function isScarfName(name: string): boolean {
  const words = name.toLowerCase().split(/[\s-]+/).map((w) => w.replace(/[^a-z]/g, "")).filter(Boolean);
  return words.length > 0 && SCARF_NOUNS.has(words[words.length - 1]);
}

/**
 * Trench coats, blazers and jackets get their own types by the same last-word rule as scarves,
 * so a look-alike name keeps its own type: "Camel trench coat" and "Beige trench" are trench
 * coats; "Navy wool blazer" and "Blazer jacket" are blazers; "Denim jacket" is a jacket. But
 * "Trench-style dress" and "Blazer dress" stay dresses, "Jacket-print top" a top, and any other
 * coat ("Black wool coat") stays outerwear. Accessory and scarf names are checked first.
 */
function lastTwoWords(name: string): [string, string] {
  const words = name.toLowerCase().split(/[\s-]+/).map((w) => w.replace(/[^a-z]/g, "")).filter(Boolean);
  return [words.at(-2) ?? "", words.at(-1) ?? ""];
}
const TRENCHES = new Set(["trench", "trenches"]);
const COATS = new Set(["coat", "coats"]);
const BLAZERS = new Set(["blazer", "blazers"]);
const JACKETS = new Set(["jacket", "jackets"]);

export function isTrenchCoatName(name: string): boolean {
  const [before, last] = lastTwoWords(name);
  return TRENCHES.has(last) || (COATS.has(last) && TRENCHES.has(before));
}

export function isBlazerName(name: string): boolean {
  const [before, last] = lastTwoWords(name);
  return BLAZERS.has(last) || (JACKETS.has(last) && BLAZERS.has(before));
}

export function isJacketName(name: string): boolean {
  return JACKETS.has(lastTwoWords(name)[1]) && !isBlazerName(name);
}

/** Wardrobe setup: 5 typed pieces to continue, 10 encouraged (pilot metric). */
export const MIN_WARDROBE_ITEMS = 5;
export const GOAL_WARDROBE_ITEMS = 10;
export const MAX_WARDROBE_ITEMS = 100;

/** Spending safeguard for AI tagging (Haiku): per student per UTC day. */
export const USER_DAILY_TAGS = 40;

export const MAX_ITEM_NAME = 60;
export const MAX_ITEM_COLORS = 3;

/**
 * What still stops SOLA from building a complete outfit: something for the top half
 * (top or dress), something for the bottom half (bottom or dress), and shoes.
 */
export function missingForOutfits(categories: readonly (Category | null)[]): ("top" | "bottom" | "shoes")[] {
  const has = (c: Category) => categories.includes(c);
  const missing: ("top" | "bottom" | "shoes")[] = [];
  if (!has("top") && !has("dress")) missing.push("top");
  if (!has("bottom") && !has("dress")) missing.push("bottom");
  if (!has("shoes")) missing.push("shoes");
  return missing;
}
