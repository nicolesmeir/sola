import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { createClaudeClothingTagger, createFakeClothingTagger } from "./clothing-tagger.js";
import { CLOTHING_TAGGING_SYSTEM, TAGGING_PROMPT_VERSION } from "./prompts/clothing-tagging.js";
import { createToolExecutor, type StylistContext } from "./stylist/tools.js";
import { createFakeWeatherClient } from "../weather/weather.js";

/** Light grey / dark grey in AI tagging (mocked Claude replies: no network, no cost) and in the stylist's tools. */
const FAKE_KEY = ["sk", "ant", "test", "g".repeat(40)].join("-");

function taggerReplying(answer: unknown) {
  const body = {
    id: "msg_test", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_sequence: null,
    content: [{ type: "text", text: JSON.stringify(answer) }], stop_reason: "end_turn", usage: { input_tokens: 900, output_tokens: 40 },
  };
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", "request-id": "req" } }));
  return createClaudeClothingTagger(FAKE_KEY, { fetch: fetch as unknown as typeof globalThis.fetch, log: () => {} });
}

describe("AI tagging with the split greys", () => {
  it("offers the model light-grey and dark-grey, never plain grey (prompt v5: after dev's outerwear prompt v4)", () => {
    expect(TAGGING_PROMPT_VERSION).toBe("clothing-tagging-v5");
    expect(CLOTHING_TAGGING_SYSTEM).toContain("brown, light-grey, dark-grey, navy");
    // dev's earlier rules are kept: scarf (v3) and trench coat, blazer and jacket (v4).
    expect(CLOTHING_TAGGING_SYSTEM).toContain("Use scarf for scarves, shawls, pashminas, snoods and wraps.");
    expect(CLOTHING_TAGGING_SYSTEM).toContain("A trench coat is trench_coat, a blazer is blazer, a jacket is jacket, and any other coat is outerwear.");
    expect(CLOTHING_TAGGING_SYSTEM).not.toMatch(/[ ,(]grey\b/); // a plain "grey", not light-/dark-grey
  });

  it("keeps light-grey and dark-grey from the model's answer", async () => {
    const tagger = taggerReplying({ is_clothing: true, category: "top", colors: ["light-grey", "dark-grey"], name: "Striped knit sweater" });
    expect(await tagger.tag(Buffer.from("jpeg"))).toEqual({
      kind: "tags",
      tags: { category: "top", colors: ["light-grey", "dark-grey"], name: "Striped knit sweater" },
    });
  });

  it("an answer with the old grey isn't saved as a tag: she picks the colors herself, nothing crashes", async () => {
    const tagger = taggerReplying({ is_clothing: true, category: "bottom", colors: ["grey"], name: "Grey trousers" });
    expect(await tagger.tag(Buffer.from("jpeg"))).toEqual({ kind: "unrecognized" });
  });

  it("the fake tagger used in tests and E2E tags charcoal as dark-grey", async () => {
    const charcoal = await sharp({ create: { width: 60, height: 80, channels: 3, background: "#36393b" } }).jpeg().toBuffer();
    expect(await createFakeClothingTagger().tag(charcoal)).toMatchObject({ tags: { colors: ["dark-grey"] } });
  });
});

describe("the stylist with old and new greys", () => {
  it("get_wardrobe passes saved colors through unchanged, legacy grey included", async () => {
    const ctx: StylistContext = {
      items: [
        { id: "t1", name: "Soft knit sweater", category: "top", colors: ["grey"] },
        { id: "b1", name: "Wide trousers", category: "bottom", colors: ["dark-grey"] },
        { id: "s1", name: "Canvas sneakers", category: "shoes", colors: ["light-grey", "white"] },
      ],
      style: { answers: {}, summary: null },
      location: null,
      weather: createFakeWeatherClient(),
      today: new Date().toISOString().slice(0, 10),
    };
    const listed = JSON.parse(await createToolExecutor(ctx).run("get_wardrobe", { types: [] }));
    expect(listed.map((i: { colors: string[] }) => i.colors)).toEqual([["grey"], ["dark-grey"], ["light-grey", "white"]]);
  });
});
