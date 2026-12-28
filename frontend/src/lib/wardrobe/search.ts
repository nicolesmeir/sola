import { CATEGORY_NAMES, colorLabel, type WardrobeItem } from "./options";

/**
 * My Wardrobe's search: does this piece match what she typed? Case-insensitive, against its name,
 * type and colors; spaces around the query are ignored. Several words must each match somewhere,
 * so "cream top" finds a cream top but not cream trousers. An empty query matches everything.
 */
export function matchesSearch(item: Pick<WardrobeItem, "name" | "category" | "colors">, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [item.name, item.category ? CATEGORY_NAMES[item.category] : "", ...item.colors.map(colorLabel)].join(" ").toLowerCase();
  return words.every((w) => text.includes(w));
}
