import type { DayWeather, TodayWeather } from "./types";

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

/** "14–21°C · Partly cloudy" for the start screen ("18°C" when min and max are the same). */
export function todaySummary(w: TodayWeather): string {
  const temp = w.minC === w.maxC ? `${w.maxC}°C` : `${w.minC}–${w.maxC}°C`;
  const words = w.conditions.trim();
  return words ? `${temp} · ${words[0].toUpperCase()}${words.slice(1)}` : temp;
}

/** Material Symbols icon for the backend's plain-words conditions (describeWeatherCode). */
export function weatherIcon(conditions: string | null | undefined): string {
  switch (conditions) {
    case "clear sky":
      return "sunny";
    case "partly cloudy":
      return "partly_cloudy_day";
    case "overcast":
      return "cloud";
    case "fog":
      return "foggy";
    case "drizzle":
    case "rain":
    case "rain showers":
      return "rainy";
    case "snow":
    case "snow showers":
      return "weather_snowy";
    case "thunderstorm":
      return "thunderstorm";
    default:
      return "partly_cloudy_day";
  }
}
