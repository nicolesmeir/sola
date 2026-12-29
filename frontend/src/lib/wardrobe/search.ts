import { CATEGORY_LABELS } from "@/lib/types";
import { CATEGORY_NAMES, colorLabel, itemTitle, type WardrobeItem } from "./options";

/** Splits text into lowercase words: "Wide-leg" → ["wide", "leg"]. */
const wordsOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * My Wardrobe's search: does this piece match what she typed? Case-insensitive, against its
 * displayed title ("New piece" when it has no name or type), name, type (singular and plural:
 * "top" and "tops", "scarf" and "scarves") and colors; spaces around the query are ignored.
 * Each word she types must match the start of a word of the piece, so "cre" finds "Cream" but
 * "red" doesn't find "tailored", and several words must all match ("cream top" finds a cream top,
 * not cream trousers). An empty query matches everything.
 */
export function matchesSearch(item: Pick<WardrobeItem, "name" | "category" | "colors">, query: string): boolean {
  const wanted = wordsOf(query);
  if (!wanted.length) return true;
  const have = wordsOf(
    [
      itemTitle(item),
      item.name,
      item.category ? `${CATEGORY_NAMES[item.category]} ${CATEGORY_LABELS[item.category]}` : "",
      ...item.colors.map(colorLabel),
    ].join(" "),
  );
  return wanted.every((w) => have.some((h) => h.startsWith(w)));
}
