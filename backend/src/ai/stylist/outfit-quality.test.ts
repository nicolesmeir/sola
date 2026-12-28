import { describe, expect, it, vi } from "vitest";
import { MAX_EXPLANATION, validateOutfits } from "../../domain/outfits.js";
import { CATEGORIES } from "../../domain/wardrobe.js";
import { createFakeWeatherClient } from "../../weather/weather.js";
import { STYLIST_PROMPT_VERSION, STYLIST_SYSTEM } from "../prompts/stylist.js";
import { createClaudeStylist, createFakeStylist, STYLIST_MODEL, STYLIST_MODELS } from "./agent.js";
import type { StylistContext } from "./tools.js";

/**
 * What the student gets from the stylist, end to end: the real agent loop on the final
 * Haiku prompt, with Claude's answers mocked through a stubbed fetch (no network, no cost),
 * then the same validateOutfits() check the route runs before anything is shown.
 */
const FAKE_KEY = ["sk", "ant", "test", "q".repeat(40)].join("-");
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const ctx = (over: Partial<StylistContext> = {}): StylistContext => ({
  items: [
    { id: "t1", name: "Cream knit sweater", category: "top", colors: ["cream"] },
    { id: "b1", name: "Wide grey trousers", category: "bottom", colors: ["grey"] },
    { id: "d1", name: "Black slip dress", category: "dress", colors: ["black"] },
    { id: "s1", name: "White sneakers", category: "shoes", colors: ["white"] },
    { id: "c1", name: "Camel trench", category: "outerwear", colors: ["camel"] },
  ],
  style: { answers: { aesthetic: ["minimal"] }, summary: null },
  location: { city: "Jerusalem", lat: 31.77, lon: 35.21 },
  weather: createFakeWeatherClient(), // today 14–21 °C; tomorrow 6–11 °C, 80% rain
  today: day(0),
  ...over,
});

const reply = (stop_reason: string, content: unknown[]) => ({
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: STYLIST_MODEL,
  content,
  stop_reason,
  stop_sequence: null,
  usage: { input_tokens: 1500, output_tokens: 250 },
});
const toolTurn = (...calls: [name: string, input: unknown][]) =>
  reply("tool_use", calls.map(([name, input], i) => ({ type: "tool_use", id: `tu${i}`, name, input })));
const answerTurn = (answer: unknown) => reply("end_turn", [{ type: "text", text: JSON.stringify(answer) }]);

/** A Claude stylist whose API calls return the given replies, in order. */
function mockedHaiku(...replies: unknown[]) {
  let i = 0;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed like fetch for mock.calls
  const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) =>
    new Response(JSON.stringify(replies[Math.min(i++, replies.length - 1)]), {
      status: 200,
      headers: { "content-type": "application/json", "request-id": "req" },
    }),
  );
  const logs: string[] = [];
  const stylist = createClaudeStylist(FAKE_KEY, { fetch: fetch as unknown as typeof globalThis.fetch, log: (m) => logs.push(m) });
  const body = (n: number) => JSON.parse(String(fetch.mock.calls[n][1]?.body));
  return { stylist, fetch, logs, body };
}

/** The route's check: only outfits made of her own, typed pieces are kept. */
const ownedBy = (c: StylistContext) => new Map(c.items.map((i) => [i.id, i.category]));

describe("outfits use only the student's own clothes", () => {
  it("drops outfits with invented or someone else's pieces, and keeps the ones from her wardrobe", async () => {
    const { stylist, body } = mockedHaiku(
      toolTurn(["get_wardrobe", { types: [] }]),
      answerTurn({
        message: "Two easy looks for today.",
        outfits: [
          { title: "Soft Campus Layers", item_ids: ["t1", "b1", "s1"], explanation: "The cream knit keeps it soft and polished for class." },
          { title: "New Boots Look", item_ids: ["t1", "b1", "s1", "boots-from-a-shop"], explanation: "Invented boots." },
          { title: "Borrowed Blazer", item_ids: ["t1", "b1", "s1", "other-students-blazer"], explanation: "Not hers." },
          { title: "Evening Ease", item_ids: ["d1", "s1", "c1"], explanation: "The slip dress with the trench is easy for dinner." },
        ],
        missing: [],
      }),
    );
    const c = ctx();
    const result = await stylist.style("Two options for classes and dinner", c);
    if (result.kind !== "answer") throw new Error(`expected an answer, got ${result.kind}`);

    // Claude was only ever shown her own pieces.
    const shown = JSON.parse(body(1).messages[2].content[0].content).map((i: { id: string }) => i.id);
    expect(shown).toEqual(["t1", "b1", "d1", "s1", "c1"]);

    const { outfits, dropped } = validateOutfits(result.answer.outfits, ownedBy(c));
    expect(outfits.map((o) => o.title)).toEqual(["Soft Campus Layers", "Evening Ease"]);
    expect(outfits.flatMap((o) => o.itemIds).every((id) => ownedBy(c).has(id))).toBe(true);
    expect(dropped).toBe(2);
  });

  it("one invented piece is enough to drop an otherwise complete outfit", async () => {
    const { stylist } = mockedHaiku(
      answerTurn({ message: "Here you go.", outfits: [{ title: "Shop It", item_ids: ["t1", "b1", "s1", "bag-to-buy"], explanation: "Buy this bag." }], missing: [] }),
    );
    const c = ctx();
    const result = await stylist.style("something for class", c);
    if (result.kind !== "answer") throw new Error(`expected an answer, got ${result.kind}`);
    expect(validateOutfits(result.answer.outfits, ownedBy(c))).toEqual({ outfits: [], dropped: 1 });
  });

  it("when her wardrobe can't make an outfit, she's told what to add instead", async () => {
    const onlyATop = ctx({ items: ctx().items.filter((i) => i.category !== "shoes" && i.category !== "dress").slice(0, 1) });
    const { stylist } = mockedHaiku(
      answerTurn({ message: "Add a few more pieces and I can style a full look.", outfits: [], missing: ["bottom", "shoes"] }),
    );
    const result = await stylist.style("an outfit for class", onlyATop);
    expect(result).toMatchObject({ kind: "answer", answer: { outfits: [], missing: ["bottom", "shoes"] } });

    // The fake stylist used in E2E follows the same rule.
    const fake = await createFakeStylist().style("an outfit for class", onlyATop);
    expect(fake).toMatchObject({ kind: "answer", answer: { outfits: [] } });
    expect(fake.kind === "answer" && fake.answer.missing).toEqual(expect.arrayContaining(["bottom", "shoes"]));
  });
});

describe("weather awareness", () => {
  it("tells Claude her city, gives it the forecast for the day she asked about, and returns that day", async () => {
    const { stylist, body } = mockedHaiku(
      toolTurn(["get_weather", { date: day(1) }]),
      answerTurn({
        message: "A warm look for a rainy day.",
        outfits: [{ title: "Rainy Day Layers", item_ids: ["t1", "b1", "s1", "c1"], explanation: "The trench keeps you dry for 6–11°C and rain." }],
        missing: [],
      }),
    );
    const result = await stylist.style("What should I wear tomorrow?", ctx());

    expect(body(0).messages[0].content).toContain("The student is in Jerusalem.");
    const forecast = JSON.parse(body(1).messages[2].content[0].content);
    expect(forecast).toMatchObject({ date: day(1), minC: 6, maxC: 11, rainChance: 80, conditions: "rain" });
    expect(result).toMatchObject({ kind: "answer", weather: { city: "Jerusalem", date: day(1), minC: 6, maxC: 11 } });
  });

  it("without a city, says weather isn't available and doesn't make up a forecast", async () => {
    const forecast = vi.fn();
    const noCity = ctx({ location: null, weather: { forecast, searchPlaces: vi.fn() } });
    const { stylist, body } = mockedHaiku(
      toolTurn(["get_weather", { date: day(0) }]),
      answerTurn({ message: "Two looks for today.", outfits: [{ title: "Easy", item_ids: ["t1", "b1", "s1"], explanation: "Simple and comfy." }], missing: [] }),
    );
    const result = await stylist.style("something for today", noCity);

    expect(body(0).messages[0].content).toContain("hasn't set a city, so weather isn't available");
    expect(body(1).messages[2].content[0].content).toMatch(/No city set/);
    expect(forecast).not.toHaveBeenCalled();
    expect(result).toMatchObject({ kind: "answer", weather: null });
  });

  it("the prompt asks for layers when it's cold or rainy and lighter pieces when it's warm", () => {
    expect(STYLIST_SYSTEM).toContain("Use it whenever the outfit will be worn outside or on a specific day");
    expect(STYLIST_SYSTEM).toMatch(/layers and closed shoes when it's cold or rainy, lighter pieces when it's warm/);
  });

  it("the fake stylist adds her coat on the cold, rainy day and not on the mild one", async () => {
    const fake = createFakeStylist();
    const mild = await fake.style("one outfit for today", ctx());
    const rainy = await fake.style("one outfit for tomorrow", ctx());
    expect(mild.kind === "answer" && mild.answer.outfits[0].item_ids).not.toContain("c1");
    expect(rainy.kind === "answer" && rainy.answer.outfits[0].item_ids).toContain("c1");
    expect(rainy.kind === "answer" && rainy.answer.outfits[0].explanation).toContain("6–11°C and rain");
  });
});

describe("explanation length", () => {
  const owned = ownedBy(ctx());
  const explain = (explanation: string) =>
    validateOutfits([{ title: "Look", item_ids: ["t1", "b1", "s1"], explanation }], owned).outfits[0].explanation;

  it("the display limit leaves room for everything the prompt allows", () => {
    const [, target, hardMax] = STYLIST_SYSTEM.match(/about (\d+) characters and never more than (\d+)/) ?? [];
    expect(Number(target)).toBe(220);
    expect(Number(hardMax)).toBe(260);
    expect(MAX_EXPLANATION).toBeGreaterThanOrEqual(Number(hardMax));
  });

  it("keeps an explanation within the prompt's limit word for word", () => {
    const sentence = "The cream knit and wide trousers feel easy for a long day of classes. ";
    const atLimit = sentence.repeat(4).slice(0, 259).trimEnd() + ".";
    expect(atLimit.length).toBeLessThanOrEqual(260);
    expect(explain(atLimit)).toBe(atLimit);
  });

  it("shortens an over-long explanation at a sentence end, never mid-word", () => {
    const long = "The trench keeps you warm and dry on the walk to campus. ".repeat(10);
    const shown = explain(long);
    expect(shown.length).toBeLessThanOrEqual(MAX_EXPLANATION);
    expect(shown).toMatch(/campus\.$/);
    expect(long.startsWith(shown)).toBe(true);
  });

  it("the fake stylist's 'in detail' answer is also cut down to the display limit", async () => {
    const result = await createFakeStylist().style("one outfit in detail", ctx());
    if (result.kind !== "answer") throw new Error(`expected an answer, got ${result.kind}`);
    expect(result.answer.outfits[0].explanation.length).toBeGreaterThan(MAX_EXPLANATION);
    expect(validateOutfits(result.answer.outfits, owned).outfits[0].explanation.length).toBeLessThanOrEqual(MAX_EXPLANATION);
  });
});

describe("compatibility with the final Haiku prompt", () => {
  it("runs on Haiku 5.5 by default, with Opus 5.5 kept as the only alternative", () => {
    expect(STYLIST_MODEL).toBe("claude-haiku-5-5");
    expect([...STYLIST_MODELS].sort()).toEqual(["claude-haiku-5-5", "claude-opus-5-5"]);
  });

  it("sends the current prompt, strict tools and a structured-answer format Haiku supports", async () => {
    const { stylist, body, logs } = mockedHaiku(
      answerTurn({ message: "Here you go.", outfits: [{ title: "Easy", item_ids: ["t1", "b1", "s1"], explanation: "Comfy for class." }], missing: [] }),
    );
    await stylist.style("something for class", ctx());
    const req = body(0);

    expect(req.model).toBe("claude-haiku-5-5");
    expect(req.system).toBe(STYLIST_SYSTEM);
    expect(req.tools.map((t: { name: string }) => t.name)).toEqual(["get_wardrobe", "get_style_profile", "get_weather"]);
    expect(req.tools.every((t: { strict: boolean }) => t.strict)).toBe(true);
    expect(req.tool_choice).toBeUndefined();
    expect(req.output_config.effort).toBe("medium");

    const format = req.output_config.format;
    expect(format.type).toBe("json_schema");
    expect(format.schema.required).toEqual(expect.arrayContaining(["message", "outfits", "missing"]));
    expect(format.schema.properties.missing.items.enum).toEqual([...CATEGORIES]);
    expect(format.schema.properties.outfits.items.required).toEqual(expect.arrayContaining(["title", "item_ids", "explanation"]));

    expect(logs.at(-1)).toContain(`(${STYLIST_PROMPT_VERSION}, claude-haiku-5-5)`);
  });

  it("an answer that doesn't fit the format is never shown", async () => {
    const { stylist } = mockedHaiku(answerTurn({ message: "Hi", outfits: [{ title: "Look", items: ["t1"] }], missing: ["accessories"] }));
    expect(await stylist.style("something", ctx())).toEqual({ kind: "unusable", reason: "answer did not fit the format" });
  });
});
