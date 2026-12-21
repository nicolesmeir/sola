import type { Category } from "@/lib/types";

export type OutfitItem = { id: string; name: string; category: Category; url: string };
export type Outfit = { id: string; title: string; explanation: string; items: OutfitItem[] };
export type DayWeather = { city: string; date: string; minC: number; maxC: number; rainChance: number | null; conditions: string };
export type Place = { name: string; country: string; admin: string | null; lat: number; lon: number };
export type WeatherLocation = { city: string; lat: number; lon: number };

/** GET /api/stylist */
export type StylistStatus = {
  available: boolean;
  location: WeatherLocation | null;
  requestsLeft: number;
  missingForOutfits: ("top" | "bottom" | "shoes")[];
};

export type StylistAnswer =
  | { kind: "outfits"; requestId: string; message: string; weather: DayWeather | null; outfits: Outfit[]; requestsLeft: number }
  | { kind: "insufficient"; message: string; requestsLeft: number }
  | { kind: "error"; message: string; off?: boolean; requestsLeft?: number };

/** "Tel Aviv, Israel" from a geocoding result. */
export const placeLabel = (p: Place) => [p.name, p.admin && p.admin !== p.name ? p.admin : null, p.country].filter(Boolean).join(", ");
