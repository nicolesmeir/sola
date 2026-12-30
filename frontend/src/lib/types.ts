export const CATEGORIES = [
  "top",
  "bottom",
  "dress",
  "outerwear",
  "trench_coat",
  "blazer",
  "jacket",
  "shoes",
  "bag",
  "accessory",
  "scarf",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  top: "Tops",
  bottom: "Bottoms",
  dress: "Dresses",
  outerwear: "Outerwear",
  trench_coat: "Trench Coats",
  blazer: "Blazers",
  jacket: "Jackets",
  shoes: "Shoes",
  bag: "Bags",
  accessory: "Accessories",
  scarf: "Scarves",
};

export const FORMALITIES = ["casual", "smart-casual", "formal"] as const;
export type Formality = (typeof FORMALITIES)[number];

export const SEASONS = ["all", "warm", "cold"] as const;
export type Season = (typeof SEASONS)[number];

export type ClothingItem = {
  id: string;
  user_id: string;
  image_path: string;
  name: string;
  category: Category;
  colors: string[];
  style_tags: string[];
  season: Season | null;
  formality: Formality | null;
  ai_confidence: number | null;
  user_corrected: boolean;
  created_at: string;
};

/** ClothingItem plus a short-lived signed URL for display. */
export type ClothingItemWithUrl = ClothingItem & { image_url: string };

export type StyleSummary = {
  aesthetic: string;
  palette: { name: string; hex: string }[];
  key_formulas: string[];
  summary: string;
};

/** An inspiration photo and a short-lived link to show it. */
export type InspirationPhoto = { key: string; url: string };

/** GET /api/inspiration */
export type InspirationView = {
  photos: InspirationPhoto[];
  /** Only set when it describes the current photos and answers. */
  summary: StyleSummary | null;
  /** My Style: the latest saved analysis, also when photos or answers changed since. */
  latest: { summary: StyleSummary; upToDate: boolean; analyzedAt: string | null } | null;
  /** Keys of the looks the AI analyzes (gallery order): all of them, unless mustChoose. */
  analyzed: string[];
  /** Only for a student with more than `limits.max` looks from before the 3–8 limit: she picks which to use. */
  mustChoose: boolean;
  analysesLeft: number;
  /** 3–8 looks, and every look is analyzed. */
  limits: { min: number; max: number };
  /** false when no API key is configured (analysis is off; the page says so). */
  analysisAvailable: boolean;
};

export type OnboardingStep = "style" | "inspiration" | "wardrobe" | "review" | "done";
export const ONBOARDING_ORDER: OnboardingStep[] = [
  "style",
  "inspiration",
  "wardrobe",
  "review",
  "done",
];
