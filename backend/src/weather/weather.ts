/**
 * Weather for outfit suggestions, from Open-Meteo (free for non-commercial use, no API key;
 * terms checked 2026-12-21: < 10,000 calls/day, CC BY 4.0 attribution "Weather data by
 * Open-Meteo.com" next to any weather shown; city search data from GeoNames).
 * Only the city the student chose is sent (its coordinates), never precise location.
 * Open-Meteo keeps server logs (including coordinates) for up to 90 days.
 */

export type Place = { name: string; country: string; admin: string | null; lat: number; lon: number };
export type DayWeather = {
  date: string; // YYYY-MM-DD in the place's time zone
  minC: number;
  maxC: number;
  rainChance: number | null; // %
  conditions: string;
};

/**
 * A place's daily forecast, plus its UTC offset when Open-Meteo answered (timezone=auto), so
 * callers can tell which entry is *today* there. The offset sits on the list, not on each day,
 * so the days the stylist sends to Claude stay exactly as before.
 */
export type Forecast = DayWeather[] & { utcOffsetSeconds?: number };

/** Today's date (YYYY-MM-DD) in a place with this UTC offset. Unknown offset: UTC. */
export function localDate(nowMs: number, utcOffsetSeconds = 0): string {
  return new Date(nowMs + utcOffsetSeconds * 1000).toISOString().slice(0, 10);
}

export interface WeatherClient {
  /** Up to 7 days from today, in the place's own time zone. */
  forecast(lat: number, lon: number): Promise<Forecast>;
  searchPlaces(query: string): Promise<Place[]>;
}

/** WMO weather codes → plain words (Open-Meteo docs). */
export function describeWeatherCode(code: number): string {
  if (code === 0) return "clear sky";
  if (code <= 2) return "partly cloudy";
  if (code === 3) return "overcast";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if (code >= 61 && code <= 67) return "rain";
  if (code >= 71 && code <= 77) return "snow";
  if (code >= 80 && code <= 82) return "rain showers";
  if (code === 85 || code === 86) return "snow showers";
  if (code >= 95) return "thunderstorm";
  return "mixed weather";
}

/**
 * Today's forecast for the student's saved city, for the line on the stylist's start screen:
 * the entry dated today in the city's own time zone.
 * Never blocks the page: no city, a failure, a slow answer (default 2.5 s) or no entry for
 * today all give null,
 * and the page shows the city without a forecast. Same cached Open-Meteo call as the stylist;
 * no AI is involved.
 */
export async function todayForecast(
  weather: WeatherClient,
  location: { lat: number; lon: number } | null,
  timeoutMs = 2500,
  now: () => number = Date.now,
): Promise<DayWeather | null> {
  if (!location) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    const days = await Promise.race([weather.forecast(location.lat, location.lon), timeout]);
    if (!days) return null;
    // Not days[0]: a forecast cached just before the city's midnight starts with yesterday.
    const today = localDate(now(), days.utcOffsetSeconds);
    return days.find((d) => d.date === today) ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const CACHE_MS = 30 * 60 * 1000;

export function createOpenMeteoClient(fetchImpl: typeof fetch = fetch): WeatherClient {
  const cache = new Map<string, { at: number; days: Forecast }>();
  const get = async (url: string) => {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`weather service answered ${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  };
  return {
    async forecast(lat, lon) {
      const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
      const hit = cache.get(key);
      if (hit && Date.now() - hit.at < CACHE_MS) return hit.days;
      const url = new URL("https://api.open-meteo.com/v1/forecast");
      url.search = new URLSearchParams({
        latitude: lat.toFixed(4),
        longitude: lon.toFixed(4),
        daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
        timezone: "auto",
        forecast_days: "7",
      }).toString();
      const body = (await get(url.toString())) as {
        utc_offset_seconds?: number;
        daily?: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max?: (number | null)[]; weather_code: number[] };
      };
      const d = body.daily;
      if (!d?.time?.length) throw new Error("weather service returned no forecast");
      const days: Forecast = d.time.map((date, i) => ({
        date,
        minC: Math.round(d.temperature_2m_min[i]),
        maxC: Math.round(d.temperature_2m_max[i]),
        rainChance: d.precipitation_probability_max?.[i] ?? null,
        conditions: describeWeatherCode(d.weather_code[i]),
      }));
      if (typeof body.utc_offset_seconds === "number") days.utcOffsetSeconds = body.utc_offset_seconds;
      cache.set(key, { at: Date.now(), days });
      return days;
    },
    async searchPlaces(query) {
      const q = query.trim();
      if (q.length < 2) return [];
      const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
      url.search = new URLSearchParams({ name: q.slice(0, 80), count: "5", language: "en", format: "json" }).toString();
      const body = (await get(url.toString())) as {
        results?: { name: string; country?: string; admin1?: string; latitude: number; longitude: number }[];
      };
      return (body.results ?? []).map((r) => ({
        name: r.name,
        country: r.country ?? "",
        admin: r.admin1 ?? null,
        lat: r.latitude,
        lon: r.longitude,
      }));
    },
  };
}

/** Local/tests only: mild, dry weather; one rainy cold day for tests that need it. */
export function createFakeWeatherClient(): WeatherClient {
  return {
    async forecast() {
      const today = new Date();
      // Dates are UTC days, so the offset is 0.
      return Object.assign(Array.from({ length: 7 }, (_, i) => {
        const d = new Date(today.getTime() + i * 86_400_000).toISOString().slice(0, 10);
        return i === 1
          ? { date: d, minC: 6, maxC: 11, rainChance: 80, conditions: "rain" }
          : { date: d, minC: 14, maxC: 21, rainChance: 10, conditions: "partly cloudy" };
      }), { utcOffsetSeconds: 0 });
    },
    async searchPlaces(query) {
      if (query.trim().length < 2) return [];
      return [{ name: "Tel Aviv", country: "Israel", admin: "Tel Aviv", lat: 32.0809, lon: 34.7806 }];
    },
  };
}
