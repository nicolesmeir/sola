import { describe, expect, it } from "vitest";
import { weatherLine } from "./weather";

const w = { city: "Tel Aviv", date: "2026-12-22", minC: 14, maxC: 21, rainChance: 10, conditions: "partly cloudy" };

describe("weatherLine", () => {
  it("names the day and leaves out a low chance of rain", () => {
    expect(weatherLine(w, "2026-12-22")).toBe("Today in Tel Aviv · 14–21°C · partly cloudy");
    expect(weatherLine({ ...w, rainChance: 80, conditions: "rain" }, "2026-12-21")).toBe("Tomorrow in Tel Aviv · 14–21°C · rain · 80% chance of rain");
    expect(weatherLine(w, "2026-12-19")).toBe("Tuesday in Tel Aviv · 14–21°C · partly cloudy");
  });
});
