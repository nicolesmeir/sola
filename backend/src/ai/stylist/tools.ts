/**
 * The stylist agent's read-only tools. They only ever read the signed-in student's own
 * data (passed in by the route), so the model can't reach anyone else's wardrobe.
 */
import { CATEGORIES, type Category, type StoredColor } from "../../domain/wardrobe.js";
import { safeErrorSummary } from "../../log.js";
import type { DayWeather, WeatherClient } from "../../weather/weather.js";

export type StylistItem = { id: string; name: string; category: Category; colors: StoredColor[] };
export type StylistContext = {
  items: StylistItem[];
  /** summaryUpToDate: false when she changed her answers or photos after the analysis. */
  style: { answers: Record<string, string[]>; summary: unknown | null; summaryUpToDate?: boolean };
  location: { city: string; lat: number; lon: number } | null;
  weather: WeatherClient;
  today: string; // YYYY-MM-DD
};

export const STYLIST_TOOLS = [
  {
    name: "get_wardrobe",
    description: "List the student's own clothing pieces (id, type, colors, name). Pass types to filter, or an empty list for everything.",
    strict: true,
    input_schema: {
      type: "object" as const,
      properties: { types: { type: "array", items: { type: "string", enum: [...CATEGORIES] } } },
      required: ["types"],
      additionalProperties: false,
    },
  },
  {
    name: "get_style_profile",
    description: "The student's style questionnaire answers and, if available, her AI style summary.",
    strict: true,
    input_schema: { type: "object" as const, properties: {}, required: [], additionalProperties: false },
  },
  {
    name: "get_weather",
    description: "Forecast for the student's city on a date (YYYY-MM-DD, today up to 6 days ahead): min/max °C, chance of rain, conditions.",
    strict: true,
    input_schema: {
      type: "object" as const,
      properties: { date: { type: "string", description: "YYYY-MM-DD" } },
      required: ["date"],
      additionalProperties: false,
    },
  },
];

/** Runs one tool call. Returns text for the model; records the weather it looked up. */
export function createToolExecutor(ctx: StylistContext) {
  const state: { weather: (DayWeather & { city: string }) | null } = { weather: null };
  async function run(name: string, input: unknown): Promise<string> {
    const args = (input ?? {}) as { types?: unknown; date?: unknown };
    if (name === "get_wardrobe") {
      const types = Array.isArray(args.types) ? args.types.filter((t): t is Category => (CATEGORIES as readonly string[]).includes(t as string)) : [];
      const items = types.length ? ctx.items.filter((i) => types.includes(i.category)) : ctx.items;
      return JSON.stringify(items.map((i) => ({ id: i.id, type: i.category, colors: i.colors, name: i.name || i.category })));
    }
    if (name === "get_style_profile") {
      return JSON.stringify({
        questionnaire: ctx.style.answers,
        style_summary: ctx.style.summary ?? "not analyzed yet",
        ...(ctx.style.summary && ctx.style.summaryUpToDate === false
          ? { note: "She updated her style answers or inspiration after this summary. Where they differ, follow her current questionnaire answers." }
          : {}),
      });
    }
    if (name === "get_weather") {
      if (!ctx.location) return "No city set, so weather isn't available. Style without it.";
      const date = typeof args.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : ctx.today;
      try {
        const days = await ctx.weather.forecast(ctx.location.lat, ctx.location.lon);
        const day = days.find((d) => d.date === date) ?? days[0];
        state.weather = { ...day, city: ctx.location.city };
        return JSON.stringify({ city: ctx.location.city, ...day });
      } catch (err) {
        console.error(`[weather] forecast failed: ${safeErrorSummary(err)}`);
        return "Weather is temporarily unavailable. Style without it.";
      }
    }
    return `Unknown tool ${name}.`;
  }
  return { run, state };
}
