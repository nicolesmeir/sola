import { describe, expect, it, vi } from "vitest";
import { createFakeWeatherClient } from "../../weather/weather.js";
import { createClaudeStylist, createFakeStylist, STYLIST_MODEL, StylistUnavailable } from "./agent.js";
import { AiBudgetExhausted, type SpendGuard } from "../spend-guard.js";
import { createToolExecutor, type StylistContext } from "./tools.js";

/** The real Claude agent loop against a stubbed fetch: no network, no cost. */
const FAKE_KEY = ["sk", "ant", "test", "z".repeat(40)].join("-");

const ctx = (over: Partial<StylistContext> = {}): StylistContext => ({
  items: [
    { id: "t1", name: "Cream sweater", category: "top", colors: ["cream"] },
    { id: "b1", name: "Grey trousers", category: "bottom", colors: ["grey"] },
    { id: "s1", name: "Black loafers", category: "shoes", colors: ["black"] },
    { id: "c1", name: "Camel trench", category: "outerwear", colors: ["camel"] },
  ],
  style: { answers: { aesthetic: ["quiet-luxury"] }, summary: null },
  location: { city: "Tel Aviv", lat: 32.08, lon: 34.78 },
  weather: createFakeWeatherClient(),
  today: new Date().toISOString().slice(0, 10),
  ...over,
});

const msg = (stop_reason: string, content: unknown[]) => ({
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: STYLIST_MODEL,
  content,
  stop_reason,
  stop_sequence: null,
  usage: { input_tokens: 2000, output_tokens: 300 },
});
const final = { message: "Here you go.", outfits: [{ title: "Campus Ease", item_ids: ["t1", "b1", "s1"], explanation: "Comfy." }], missing: [] };

function stubSequence(...responses: { status?: number; body: unknown }[]) {
  let i = 0;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed like fetch for mock.calls
  const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => {
    const r = responses[Math.min(i++, responses.length - 1)];
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json", "request-id": "req" } });
  });
  const logs: string[] = [];
  return { fetch, logs, stylist: createClaudeStylist(FAKE_KEY, { fetch: fetch as unknown as typeof globalThis.fetch, log: (m) => logs.push(m) }) };
}

describe("Claude stylist agent", () => {
  it("runs the tools it asks for, then returns the structured answer", async () => {
    const { stylist, fetch, logs } = stubSequence(
      {
        body: msg("tool_use", [
          { type: "tool_use", id: "tu1", name: "get_wardrobe", input: { types: [] } },
          { type: "tool_use", id: "tu2", name: "get_weather", input: { date: ctx().today } },
          { type: "tool_use", id: "tu3", name: "get_style_profile", input: {} },
        ]),
      },
      { body: msg("end_turn", [{ type: "text", text: JSON.stringify(final) }]) },
    );
    const result = await stylist.style("Something for class", ctx());
    expect(result).toMatchObject({ kind: "answer", answer: final, weather: { city: "Tel Aviv", minC: 14, maxC: 21 } });

    const first = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(first.model).toBe("claude-haiku-5-5"); // the default since 2026-12-27
    expect(first.tools.map((t: { name: string; strict: boolean }) => [t.name, t.strict])).toEqual([
      ["get_wardrobe", true],
      ["get_style_profile", true],
      ["get_weather", true],
    ]);
    expect(first.tool_choice).toBeUndefined(); // forcing a tool is a 400 on Opus 5.5
    expect(first.messages[0].content).toContain("The student is in Tel Aviv");
    const second = JSON.parse(String(fetch.mock.calls[1][1]?.body));
    const results = second.messages[2].content;
    expect(results.map((r: { tool_use_id: string }) => r.tool_use_id)).toEqual(["tu1", "tu2", "tu3"]);
    expect(JSON.parse(results[0].content).map((i: { id: string }) => i.id)).toEqual(["t1", "b1", "s1", "c1"]);
    expect(logs.at(-1)).toMatch(/turns=2 stop=end_turn in=4000 out=600/);
  });

  it("first call failing → refundable; a later failure, refusal or bad JSON → used", async () => {
    await expect(stubSequence({ status: 529, body: { type: "error", error: { type: "overloaded_error", message: "x" } } }).stylist.style("x", ctx())).rejects.toBeInstanceOf(StylistUnavailable);
    const later = stubSequence(
      { body: msg("tool_use", [{ type: "tool_use", id: "a", name: "get_style_profile", input: {} }]) },
      { status: 529, body: { type: "error", error: { type: "overloaded_error", message: "x" } } },
    );
    expect((await later.stylist.style("x", ctx())).kind).toBe("unusable");
    expect(await stubSequence({ body: msg("refusal", []) }).stylist.style("x", ctx())).toEqual({ kind: "refused" });
    expect((await stubSequence({ body: msg("end_turn", [{ type: "text", text: "not json" }]) }).stylist.style("x", ctx())).kind).toBe("unusable");
  });

  it("stops after 4 tool turns", async () => {
    const loop = stubSequence({ body: msg("tool_use", [{ type: "tool_use", id: "a", name: "get_style_profile", input: {} }]) });
    expect(await loop.stylist.style("x", ctx())).toEqual({ kind: "unusable", reason: "too many tool turns" });
    expect(loop.fetch).toHaveBeenCalledTimes(4);
  });
});

describe("stylist tools", () => {
  it("filter the student's own wardrobe and handle a missing city", async () => {
    const tools = createToolExecutor(ctx({ location: null }));
    expect(JSON.parse(await tools.run("get_wardrobe", { types: ["shoes"] }))).toEqual([{ id: "s1", type: "shoes", colors: ["black"], name: "Black loafers" }]);
    expect(await tools.run("get_weather", { date: "2026-12-22" })).toMatch(/No city set/);
    expect(await tools.run("delete_everything", {})).toMatch(/Unknown tool/);
  });
});

describe("fake stylist (tests only)", () => {
  it("adds a coat on a cold, rainy day and respects the requested count", async () => {
    const fake = createFakeStylist();
    const today = await fake.style("one outfit for class", ctx());
    expect(today.kind === "answer" && today.answer.outfits.map((o) => o.item_ids)).toEqual([["t1", "b1", "s1"]]);
    const tomorrow = await fake.style("one outfit for tomorrow", ctx());
    expect(tomorrow.kind === "answer" && tomorrow.answer.outfits[0].item_ids).toEqual(["t1", "b1", "s1", "c1"]);
  });
});

describe("fake stylist: the new layers on a cold, rainy day (tests only)", () => {
  const as = (category: "trench_coat" | "jacket" | "blazer") => ctx().items.map((i) => (i.id === "c1" ? { ...i, category } : i));

  it.each(["trench_coat", "jacket"] as const)("a %s is her warm layer, and nothing is missing", async (category) => {
    const rainy = await createFakeStylist().style("one outfit for tomorrow", ctx({ items: as(category) }));
    expect(rainy).toMatchObject({ kind: "answer", answer: { outfits: [{ item_ids: ["t1", "b1", "s1", "c1"] }], missing: [] } });
  });

  it("a blazer alone isn't a warm layer: she's asked for outerwear, and the look is still complete without it", async () => {
    const rainy = await createFakeStylist().style("one outfit for tomorrow", ctx({ items: as("blazer") }));
    expect(rainy).toMatchObject({ kind: "answer", answer: { outfits: [{ item_ids: ["t1", "b1", "s1"] }], missing: ["outerwear"] } });
  });
});

describe("get_style_profile (My Style edits reach the stylist)", () => {
  const summary = { aesthetic: "Quiet Luxury", palette: [], key_formulas: [], summary: "x" };
  const read = async (style: StylistContext["style"]) => JSON.parse(await createToolExecutor(ctx({ style })).run("get_style_profile", {}));

  it("returns her current answers and summary, and says when the summary is older than her answers", async () => {
    const fresh = await read({ answers: { palette: ["noir-navy"] }, summary, summaryUpToDate: true });
    expect(fresh).toEqual({ questionnaire: { palette: ["noir-navy"] }, style_summary: summary });
    const stale = await read({ answers: { palette: ["noir-navy"] }, summary, summaryUpToDate: false });
    expect(stale.note).toMatch(/follow her current questionnaire answers/);
    expect((await read({ answers: {}, summary: null })).style_summary).toBe("not analyzed yet");
  });
});

describe("model choice and the AI budget", () => {
  const final = { message: "Here you go.", outfits: [{ title: "Easy", item_ids: ["t1", "b1", "s1"], explanation: "Comfortable for class." }], missing: [] };
  const stub = () =>
    vi.fn(async (_url: unknown, init?: RequestInit) => {
      void init;
      return new Response(JSON.stringify(msg("end_turn", [{ type: "text", text: JSON.stringify(final) }])), {
        status: 200,
        headers: { "content-type": "application/json", "request-id": "req" },
      });
    });

  it("can still run on Opus 5.5, with the same request shape", async () => {
    const fetch = stub();
    const logs: string[] = [];
    const stylist = createClaudeStylist(FAKE_KEY, { model: "claude-opus-5-5", fetch: fetch as unknown as typeof globalThis.fetch, log: (m) => logs.push(m) });
    expect((await stylist.style("class", ctx())).kind).toBe("answer");
    const body = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.output_config.effort).toBe("medium");
    expect(body.tools.every((t: { strict: boolean }) => t.strict)).toBe(true);
    expect(logs.at(-1)).toContain("claude-opus-5-5");
  });

  it("every turn goes through the budget guard; a used-up budget before the first call is passed on", async () => {
    const fetch = stub();
    const seen: string[] = [];
    const spend: SpendGuard = { run: async (params, call) => (seen.push(params.model), call()) };
    const stylist = createClaudeStylist(FAKE_KEY, { spend, fetch: fetch as unknown as typeof globalThis.fetch, log: () => {} });
    await stylist.style("class", ctx());
    expect(seen).toEqual(["claude-haiku-5-5"]);

    const broke: SpendGuard = { run: async () => Promise.reject(new AiBudgetExhausted()) };
    const blocked = createClaudeStylist(FAKE_KEY, { spend: broke, fetch: fetch as unknown as typeof globalThis.fetch, log: () => {} });
    await expect(blocked.style("class", ctx())).rejects.toBeInstanceOf(AiBudgetExhausted);
    expect(fetch).toHaveBeenCalledTimes(1); // only the first stylist's call reached "Claude"
  });
});
