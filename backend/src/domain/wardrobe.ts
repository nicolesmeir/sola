/** Clothing types SOLA styles with (matches clothing_items' check constraint). Mirrors frontend/src/lib/types.ts. */
export const CATEGORIES = ["top", "bottom", "dress", "outerwear", "shoes", "bag", "accessory"] as const;
export type Category = (typeof CATEGORIES)[number];

/**
 * Color names an item can have. A fixed list keeps AI tags and the student's own picks
 * consistent, so outfit generation can match colors. Mirrors frontend/src/lib/wardrobe/colors.ts.
 */
export const COLORS = [
  "black", "white", "cream", "beige", "camel", "brown", "grey", "navy", "blue", "denim",
  "green", "olive", "red", "burgundy", "pink", "purple", "yellow", "orange", "gold", "silver", "multicolor",
] as const;
export type Color = (typeof COLORS)[number];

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
