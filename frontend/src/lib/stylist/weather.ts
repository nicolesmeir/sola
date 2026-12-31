import type { DayWeather } from "./types";

/** "Today in Tel Aviv · 14–21°C · partly cloudy · 10% chance of rain" */
export function weatherLine(w: DayWeather, today: string): string {
  const tomorrow = today ? new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10) : "";
  const day =
    w.date === today
      ? "Today"
      : w.date === tomorrow
        ? "Tomorrow"
        : new Date(`${w.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  const rain = w.rainChance !== null && w.rainChance >= 20 ? ` · ${w.rainChance}% chance of rain` : "";
  return `${day} in ${w.city} · ${w.minC}–${w.maxC}°C · ${w.conditions}${rain}`;
}
