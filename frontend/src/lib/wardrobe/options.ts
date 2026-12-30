import { CATEGORIES, type Category } from "@/lib/types";

/** Color names an item can have (same list as backend/src/domain/wardrobe.ts), with swatches. */
export const COLOR_SWATCHES = {
  black: "#1F1E1D",
  white: "#FFFFFF",
  cream: "#F3EDE2",
  beige: "#E2D3BC",
  camel: "#C8A27A",
  brown: "#6B4A33",
  grey: "#9A9A9A",
  navy: "#1F2A44",
  blue: "#4A78B5",
  denim: "#5B7493",
  green: "#3F7A55",
  olive: "#6F7448",
  red: "#B3322E",
  burgundy: "#6E1F2B",
  pink: "#E8B4B8",
  purple: "#6C4F86",
  yellow: "#E3C25B",
  orange: "#D9813F",
  gold: "#C9A45C",
  silver: "#C4C7CC",
  multicolor: "conic-gradient(#E8B4B8, #C8A27A, #4A78B5, #3F7A55, #E8B4B8)",
} as const;
export type Color = keyof typeof COLOR_SWATCHES;
export const COLORS = Object.keys(COLOR_SWATCHES) as Color[];

export const CATEGORY_NAMES: Record<Category, string> = {
  top: "Top",
  bottom: "Bottom",
  dress: "Dress",
  outerwear: "Outerwear",
  trench_coat: "Trench Coat",
  blazer: "Blazer",
  jacket: "Jacket",
  shoes: "Shoes",
  bag: "Bag",
  accessory: "Accessory",
  scarf: "Scarf",
};
export { CATEGORIES };

export const colorLabel = (c: Color) => c.charAt(0).toUpperCase() + c.slice(1);

/** A piece as the wardrobe API returns it (photo via a short-lived link). */
export type WardrobeItem = {
  id: string;
  url: string;
  name: string;
  category: Category | null;
  colors: Color[];
  aiTagged: boolean;
};

export type WardrobeView = {
  items: WardrobeItem[];
  missingForOutfits: ("top" | "bottom" | "shoes")[];
  taggingAvailable: boolean;
  limits: { min: number; goal: number; max: number };
};

/** Same rule as the backend: a top half, a bottom half (a dress counts as both) and shoes. */
export function missingForOutfits(categories: readonly (Category | null)[]): ("top" | "bottom" | "shoes")[] {
  const has = (c: Category) => categories.includes(c);
  const missing: ("top" | "bottom" | "shoes")[] = [];
  if (!has("top") && !has("dress")) missing.push("top");
  if (!has("bottom") && !has("dress")) missing.push("bottom");
  if (!has("shoes")) missing.push("shoes");
  return missing;
}

/** Friendly nudge towards complete outfits, or null when nothing is missing. */
export function varietyHint(missing: readonly ("top" | "bottom" | "shoes")[]): string | null {
  if (!missing.length) return null;
  const words = { top: "a top", bottom: "a bottom", shoes: "shoes" };
  const list = missing.map((m) => words[m]);
  const joined = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0];
  const dress = missing.includes("top") || missing.includes("bottom") ? " (or a dress)" : "";
  return `Add ${joined}${dress} so SOLA can put together complete outfits.`;
}

/** What the edit dialog asks for before saving, one friendly message per field. */
export const PIECE_FIELD_ERRORS = {
  name: "Please add a name for this piece.",
  type: "Please choose a type.",
  colors: "Please pick at least one color.",
} as const;
export type PieceField = keyof typeof PIECE_FIELD_ERRORS;

/** The fields still missing in the edit dialog, in on-screen order (name, type, colors). */
export function missingPieceFields(p: { name: string; category: Category | null; colors: readonly unknown[] }): PieceField[] {
  const missing: PieceField[] = [];
  if (!p.name.trim()) missing.push("name");
  if (!p.category) missing.push("type");
  if (p.colors.length === 0) missing.push("colors");
  return missing;
}

/** The card title: the piece's name, or its type, or a prompt to choose one. */
export const itemTitle = (i: Pick<WardrobeItem, "name" | "category">) =>
  i.name || (i.category ? CATEGORY_NAMES[i.category] : "New piece");
