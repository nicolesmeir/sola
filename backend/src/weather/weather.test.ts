import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeWeatherClient, createOpenMeteoClient, describeWeatherCode, localDate, todayForecast, type Forecast, type WeatherClient } from "./weather.js";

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

describe("todayForecast (the stylist's weather line)", () => {
  const here = { lat: 31.77, lon: 35.21 };
  const client = (forecast: WeatherClient["forecast"]): WeatherClient => ({ forecast, searchPlaces: async () => [] });

  it("is today's forecast for the saved city", async () => {
    const today = await todayForecast(createFakeWeatherClient(), here);
    expect(today).toMatchObject({ minC: 14, maxC: 21, conditions: "partly cloudy" });
    expect(today?.date).toBe(new Date().toISOString().slice(0, 10));
  });

  it("asks for the saved city's coordinates", async () => {
    const forecast = vi.fn(async () => []);
    await todayForecast(client(forecast), here);
    expect(forecast).toHaveBeenCalledWith(31.77, 35.21);
  });

  it("is null without a city, without calling the weather service", async () => {
    const forecast = vi.fn(async () => []);
    expect(await todayForecast(client(forecast), null)).toBeNull();
    expect(forecast).not.toHaveBeenCalled();
  });

  it("is null when the weather service fails or returns nothing", async () => {
    expect(await todayForecast(client(async () => Promise.reject(new Error("down"))), here)).toBeNull();
    expect(await todayForecast(client(async () => []), here)).toBeNull();
  });

  it("doesn't hold up the page when the weather service is slow", async () => {
    const slow = client(() => new Promise((resolve) => setTimeout(() => resolve([]), 5000)));
    const started = Date.now();
    expect(await todayForecast(slow, here, 50)).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("todayForecast picks today in the city's own time zone", () => {
  const here = { lat: 31.77, lon: 35.21 };
  const day = (date: string, minC = 10) => ({ date, minC, maxC: minC + 8, rainChance: 0, conditions: "clear sky" });
  const israel = (days: ReturnType<typeof day>[]): Forecast => Object.assign(days, { utcOffsetSeconds: 2 * 3600 });
  const client = (days: Forecast): WeatherClient => ({ forecast: async () => days, searchPlaces: async () => [] });

  afterEach(() => vi.useRealTimers());

  it("knows the local date on either side of the city's midnight", () => {
    const justBeforeMidnightUtc = Date.UTC(2027, 0, 1, 22, 30); // 00:30 on 2 Jan in Israel (+2)
    expect(localDate(justBeforeMidnightUtc, 0)).toBe("2027-01-01");
    expect(localDate(justBeforeMidnightUtc, 2 * 3600)).toBe("2027-01-02");
    expect(localDate(justBeforeMidnightUtc)).toBe("2027-01-01"); // unknown offset: UTC
  });

  it("returns today's entry when a cached forecast still starts with yesterday", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2027, 0, 1, 22, 20))); // 00:20 on 2 Jan in Jerusalem
    // Fetched at 23:55 local time on 1 Jan, so it starts with 1 Jan.
    const cached = israel([day("2027-01-01", 8), day("2027-01-02", 12), day("2027-01-03", 14)]);
    expect(await todayForecast(client(cached), here)).toMatchObject({ date: "2027-01-02", minC: 12 });
  });

  it("is null when no entry matches today, so the page falls back to the city name", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2027, 0, 5, 10)));
    expect(await todayForecast(client(israel([day("2027-01-01"), day("2027-01-02")])), here)).toBeNull();
  });

  it("uses a given clock too", async () => {
    const at = Date.UTC(2027, 0, 1, 22, 20);
    const cached = israel([day("2027-01-01", 8), day("2027-01-02", 12)]);
    expect(await todayForecast(client(cached), here, 2500, () => at)).toMatchObject({ date: "2027-01-02" });
  });

  it("keeps the Open-Meteo offset with the cached days", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          utc_offset_seconds: 7200,
          daily: { time: ["2027-01-02"], temperature_2m_max: [17], temperature_2m_min: [9], precipitation_probability_max: [5], weather_code: [0] },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const days = await createOpenMeteoClient(fetchImpl as unknown as typeof fetch).forecast(31.77, 35.21);
    expect(days.utcOffsetSeconds).toBe(7200);
    expect(days[0]).toEqual({ date: "2027-01-02", minC: 9, maxC: 17, rainChance: 5, conditions: "clear sky" }); // no extra field
  });
});
