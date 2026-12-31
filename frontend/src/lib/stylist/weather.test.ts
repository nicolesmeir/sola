import { describe, expect, it } from "vitest";
import { todaySummary, weatherIcon, weatherLine } from "./weather";

const w = { city: "Tel Aviv", date: "2026-12-22", minC: 14, maxC: 21, rainChance: 10, conditions: "partly cloudy" };

describe("weatherLine", () => {
  it("names the day and leaves out a low chance of rain", () => {
    expect(weatherLine(w, "2026-12-22")).toBe("Today in Tel Aviv · 14–21°C · partly cloudy");
    expect(weatherLine({ ...w, rainChance: 80, conditions: "rain" }, "2026-12-21")).toBe("Tomorrow in Tel Aviv · 14–21°C · rain · 80% chance of rain");
    expect(weatherLine(w, "2026-12-19")).toBe("Tuesday in Tel Aviv · 14–21°C · partly cloudy");
  });
});

describe("todaySummary (start screen)", () => {
  const today = { date: "2026-12-31", minC: 14, maxC: 21, rainChance: 10, conditions: "partly cloudy" };

  it("shows the day's range and the conditions, capitalised", () => {
    expect(todaySummary(today)).toBe("14–21°C · Partly cloudy");
  });

  it("shows one temperature when min and max are the same", () => {
    expect(todaySummary({ ...today, minC: 18, maxC: 18, conditions: "clear sky" })).toBe("18°C · Clear sky");
  });

  it("handles below zero and missing conditions", () => {
    expect(todaySummary({ ...today, minC: -3, maxC: 2, conditions: "snow" })).toBe("-3–2°C · Snow");
    expect(todaySummary({ ...today, conditions: " " })).toBe("14–21°C");
  });
});

describe("weatherIcon", () => {
  it("matches every condition the backend can send", () => {
    expect(weatherIcon("clear sky")).toBe("sunny");
    expect(weatherIcon("partly cloudy")).toBe("partly_cloudy_day");
    expect(weatherIcon("overcast")).toBe("cloud");
    expect(weatherIcon("fog")).toBe("foggy");
    for (const c of ["drizzle", "rain", "rain showers"]) expect(weatherIcon(c)).toBe("rainy");
    for (const c of ["snow", "snow showers"]) expect(weatherIcon(c)).toBe("weather_snowy");
    expect(weatherIcon("thunderstorm")).toBe("thunderstorm");
  });

  it("falls back to the old cloud-and-sun icon", () => {
    expect(weatherIcon("mixed weather")).toBe("partly_cloudy_day");
    expect(weatherIcon(null)).toBe("partly_cloudy_day");
  });
});
