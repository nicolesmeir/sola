/** PR #45 + PR #47 together: tagging goes through the AI budget and keeps #47's accessory rule. */
import { describe, expect, it, vi } from "vitest";
import { createClaudeClothingTagger, TAGGING_MODEL } from "./clothing-tagger.js";
import { AiBudgetExhausted, type SpendGuard } from "./spend-guard.js";

const FAKE_KEY = ["sk", "ant", "test", "w".repeat(40)].join("-");
const answer = (out: unknown) =>
  vi.fn(async () =>
    new Response(
      JSON.stringify({
        id: "msg", type: "message", role: "assistant", model: TAGGING_MODEL, stop_reason: "end_turn", stop_sequence: null,
        content: [{ type: "text", text: JSON.stringify(out) }], usage: { input_tokens: 1049, output_tokens: 45 },
      }),
      { status: 200, headers: { "content-type": "application/json", "request-id": "req" } },
    ),
  );

describe("clothing tagging with the AI budget", () => {
  it("each tag goes through the guard (Haiku), and a watch the model typed as shoes is still filed under accessory", async () => {
    const fetch = answer({ is_clothing: true, category: "shoes", colors: ["silver"], name: "Silver watch" });
    const models: string[] = [];
    const spend: SpendGuard = { run: async (params, call) => (models.push(params.model), call()) };
    const tagger = createClaudeClothingTagger(FAKE_KEY, { fetch: fetch as unknown as typeof globalThis.fetch, spend, log: () => {} });
    expect(await tagger.tag(Buffer.from("jpeg"))).toEqual({ kind: "tags", tags: { category: "accessory", colors: ["silver"], name: "Silver watch" } });
    expect(models).toEqual(["claude-haiku-5-5"]);
  });

  it("with the budget used up, no call is made and the route can fall back to choosing the type by hand", async () => {
    const fetch = answer({});
    const spend: SpendGuard = { run: async () => Promise.reject(new AiBudgetExhausted()) };
    const tagger = createClaudeClothingTagger(FAKE_KEY, { fetch: fetch as unknown as typeof globalThis.fetch, spend, log: () => {} });
    await expect(tagger.tag(Buffer.from("jpeg"))).rejects.toBeInstanceOf(AiBudgetExhausted);
    expect(fetch).not.toHaveBeenCalled();
  });
});
