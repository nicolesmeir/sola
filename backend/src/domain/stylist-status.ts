import type { DayWeather } from "../weather/weather.js";

/**
 * The two slower lookups behind GET /api/stylist, started together: today's weather (Open-Meteo,
 * up to 2.5 s when its 30-minute cache has expired) and the student's remaining outfit requests
 * (database). The response waits only for the slower of the two, not for both in turn.
 */
export async function todayAndRequestsLeft(lookups: {
  today: () => Promise<DayWeather | null>;
  requestsLeft: () => Promise<number>;
}): Promise<{ today: DayWeather | null; requestsLeft: number }> {
  const [today, requestsLeft] = await Promise.all([lookups.today(), lookups.requestsLeft()]);
  return { today, requestsLeft };
}
