/**
 * The stylist's read-only tools: what the model can see, and what happens when weather
 * or its own input goes wrong. No network: weather comes from small stubs.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATEGORIES } from "../../domain/wardrobe.js";
import type { DayWeather, WeatherClient } from "../../weather/weather.js";
import { createToolExecutor, STYLIST_TOOLS, type StylistContext } from "./tools.js";

const TODAY = "2027-01-04";
const days: DayWeather[] = [
  { date: "2027-01-04", minC: 14, maxC: 20, rainChance: 10, conditions: "overcast" },
  { date: "2027-01-05", minC: 9, maxC: 13, rainChance: 85, conditions: "rain" },
];
const weatherFrom = (forecast: WeatherClient["forecast"]): WeatherClient => ({ forecast, searchPlaces: async () => [] });
const stubWeather = weatherFrom(async () => days);

const ctx = (over: Partial<StylistContext> = {}): StylistContext => ({
  items: [
    { id: "t1", name: "Striped shirt", category: "top", colors: ["blue", "white"] },
    { id: "b1", name: "Wide-leg jeans", category: "bottom", colors: ["denim"] },
    { id: "s1", name: "", category: "shoes", colors: ["white"] },
    { id: "a1", name: "Slim belt", category: "accessory", colors: ["black"] },
  ],
  style: { answers: { aesthetic: ["elevated-casual"] }, summary: null },
  location: { city: "Tel Aviv", lat: 32.08, lon: 34.78 },
  weather: stubWeather,
  today: TODAY,
  ...over,
});

afterEach(() => vi.restoreAllMocks());

describe("STYLIST_TOOLS schema", () => {
  it("offers exactly the three read-only tools, all strict with no extra inputs", () => {
    expect(STYLIST_TOOLS.map((t) => t.name)).toEqual(["get_wardrobe", "get_style_profile", "get_weather"]);
    for (const tool of STYLIST_TOOLS) {
      expect(tool.strict).toBe(true);
      expect(tool.input_schema.additionalProperties).toBe(false);
    }
  });

  it("lets get_wardrobe filter only by the app's own clothing types", () => {
    const wardrobe = STYLIST_TOOLS.find((t) => t.name === "get_wardrobe")!;
    const types = (wardrobe.input_schema.properties as { types: { items: { enum: string[] } } }).types;
    expect(types.items.enum).toEqual([...CATEGORIES]);
    expect(types.items.enum).toContain("scarf");
    expect(types.items.enum).toEqual(expect.arrayContaining(["trench_coat", "blazer", "jacket"]));
  });
});

describe("get_wardrobe", () => {
  const read = async (input: unknown) => JSON.parse(await createToolExecutor(ctx()).run("get_wardrobe", input));

  it("returns her whole wardrobe for an empty filter, and only id, type, colors and name", async () => {
    const all = await read({ types: [] });
    expect(all.map((i: { id: string }) => i.id)).toEqual(["t1", "b1", "s1", "a1"]);
    expect(Object.keys(all[0]).sort()).toEqual(["colors", "id", "name", "type"]);
  });

  it("filters by several types at once", async () => {
    expect((await read({ types: ["top", "bottom"] })).map((i: { id: string }) => i.id)).toEqual(["t1", "b1"]);
  });

  it("uses the type as the name when a piece has no name yet", async () => {
    expect((await read({ types: ["shoes"] }))[0]).toEqual({ id: "s1", type: "shoes", colors: ["white"], name: "shoes" });
  });

  it("ignores unknown types and malformed input instead of failing", async () => {
    expect(await read({ types: ["top", "socks"] })).toHaveLength(1);
    expect(await read({ types: ["socks"] })).toHaveLength(4);
    expect(await read({ types: "top" })).toHaveLength(4);
    expect(await read(null)).toHaveLength(4);
  });

  it("only ever sees the wardrobe it was given (the signed-in student's)", async () => {
    const tools = createToolExecutor(ctx({ items: [] }));
    expect(JSON.parse(await tools.run("get_wardrobe", { types: [] }))).toEqual([]);
  });
});

describe("get_weather", () => {
  it("returns the forecast for the asked date and remembers it for the answer", async () => {
    const tools = createToolExecutor(ctx());
    expect(JSON.parse(await tools.run("get_weather", { date: "2027-01-05" }))).toEqual({ city: "Tel Aviv", ...days[1] });
    expect(tools.state.weather).toEqual({ ...days[1], city: "Tel Aviv" });
  });

  it("falls back to today for a malformed date", async () => {
    const tools = createToolExecutor(ctx());
    expect(JSON.parse(await tools.run("get_weather", { date: "next friday" })).date).toBe(TODAY);
    expect(JSON.parse(await tools.run("get_weather", {})).date).toBe(TODAY);
  });

  it("uses the first forecast day for a date outside the forecast", async () => {
    const tools = createToolExecutor(ctx());
    expect(JSON.parse(await tools.run("get_weather", { date: "2027-03-01" })).date).toBe(days[0].date);
  });

  it("asks only for her city's coordinates", async () => {
    const forecast = vi.fn<WeatherClient["forecast"]>(async () => days);
    await createToolExecutor(ctx({ weather: weatherFrom(forecast) })).run("get_weather", { date: TODAY });
    expect(forecast).toHaveBeenCalledWith(32.08, 34.78);
  });

  it("keeps styling when the weather service fails, and logs no secrets", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = weatherFrom(async () => {
      throw new Error("connect failed for https://user:hunter2@weather.example api_key=abc123");
    });
    const tools = createToolExecutor(ctx({ weather: failing }));
    expect(await tools.run("get_weather", { date: TODAY })).toMatch(/temporarily unavailable\. Style without it/);
    expect(tools.state.weather).toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0][0]);
    expect(line).toMatch(/^\[weather\] forecast failed/);
    expect(line).not.toMatch(/hunter2|abc123/);
  });

  it("doesn't call the weather service when she hasn't set a city", async () => {
    const forecast = vi.fn<WeatherClient["forecast"]>(async () => days);
    const tools = createToolExecutor(ctx({ location: null, weather: weatherFrom(forecast) }));
    expect(await tools.run("get_weather", { date: TODAY })).toMatch(/No city set/);
    expect(forecast).not.toHaveBeenCalled();
    expect(tools.state.weather).toBeNull();
  });
});
