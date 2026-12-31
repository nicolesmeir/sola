import { describe, expect, it, vi } from "vitest";
import { createOpenMeteoClient, describeWeatherCode } from "./weather.js";

const forecastBody = {
  daily: {
    time: ["2026-12-22", "2026-12-23"],
    temperature_2m_max: [19.4, 11.2],
    temperature_2m_min: [12.6, 6.1],
    precipitation_probability_max: [5, 80],
    weather_code: [2, 63],
  },
};

function stub(body: unknown, status = 200) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed like fetch for mock.calls
  return vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
}

describe("Open-Meteo client", () => {
  it("asks only for the city's coordinates and daily summary, and maps the forecast", async () => {
    const fetch = stub(forecastBody);
    const days = await createOpenMeteoClient(fetch as unknown as typeof globalThis.fetch).forecast(32.0809, 34.7806);
    const url = new URL(String(fetch.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe("https://api.open-meteo.com/v1/forecast");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      latitude: "32.0809",
      longitude: "34.7806",
      daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
      timezone: "auto",
      forecast_days: "7",
    });
    expect(days).toEqual([
      { date: "2026-12-22", minC: 13, maxC: 19, rainChance: 5, conditions: "partly cloudy" },
      { date: "2026-12-23", minC: 6, maxC: 11, rainChance: 80, conditions: "rain" },
    ]);
  });

  it("caches a city's forecast for 30 minutes", async () => {
    const fetch = stub(forecastBody);
    const client = createOpenMeteoClient(fetch as unknown as typeof globalThis.fetch);
    await client.forecast(32.08, 34.78);
    await client.forecast(32.08, 34.78);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("searches cities (2+ characters) and fails loudly on errors", async () => {
    const fetch = stub({ results: [{ name: "Haifa", country: "Israel", admin1: "Haifa", latitude: 32.8, longitude: 34.99 }] });
    const client = createOpenMeteoClient(fetch as unknown as typeof globalThis.fetch);
    expect(await client.searchPlaces("h")).toEqual([]);
    expect(await client.searchPlaces("Haifa")).toEqual([{ name: "Haifa", country: "Israel", admin: "Haifa", lat: 32.8, lon: 34.99 }]);
    expect(String(fetch.mock.calls[0][0])).toMatch(/^https:\/\/geocoding-api\.open-meteo\.com\/v1\/search\?name=Haifa&count=5&language=en/);
    await expect(createOpenMeteoClient(stub({}, 500) as unknown as typeof globalThis.fetch).forecast(1, 1)).rejects.toThrow(/500/);
  });

  it("describes WMO weather codes in plain words", () => {
    expect(describeWeatherCode(0)).toBe("clear sky");
    expect(describeWeatherCode(65)).toBe("rain");
    expect(describeWeatherCode(95)).toBe("thunderstorm");
  });
});
