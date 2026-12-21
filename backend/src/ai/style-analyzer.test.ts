import { describe, expect, it, vi } from "vitest";
import { createClaudeStyleAnalyzer, STYLE_MODEL, StyleAnalysisUnavailable } from "./style-analyzer.js";

/**
 * The real Claude client against a stubbed fetch: no network, no cost. Checks what SOLA
 * sends and how each kind of answer is handled.
 */
const FAKE_KEY = ["sk", "ant", "test", "x".repeat(40)].join("-");
const images = [Buffer.from("img-1"), Buffer.from("img-2"), Buffer.from("img-3")];
const answers = { aesthetic: ["quiet-luxury"], palette: ["warm-neutrals"] };

const goodAnswer = {
  aesthetic: "Quiet Luxury & Soft Tailoring",
  palette: [
    { name: "Cream", hex: "#f3ede2" },
    { name: "Charcoal", hex: "36393B" },
    { name: "Camel", hex: "#C8A27A" },
  ],
  key_formulas: ["Relaxed knitwear with wide-leg trousers."],
  summary: "You love calm neutrals and soft tailoring.",
};

function message(stop_reason: string, text: string) {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: STYLE_MODEL,
    content: [{ type: "text", text }],
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 5000, output_tokens: 900 },
  };
}

function stub(status: number, body: unknown) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed like fetch for mock.calls
  const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "request-id": "req_test" } }),
  );
  const logs: string[] = [];
  const analyzer = createClaudeStyleAnalyzer(FAKE_KEY, { fetch: fetch as unknown as typeof globalThis.fetch, log: (m) => logs.push(m) });
  return { analyzer, fetch, logs };
}

describe("Claude style analyzer", () => {
  it("sends the images, answers and a structured-output request to claude-opus-5-5", async () => {
    const { analyzer, fetch } = stub(200, message("end_turn", JSON.stringify(goodAnswer)));
    await analyzer.analyze({ images, answers });

    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toMatch(/\/v1\/messages$/);
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.max_tokens).toBeLessThanOrEqual(6000);
    expect(body.output_config.effort).toBe("medium");
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.thinking).toBeUndefined(); // Opus 5.5 always thinks; no budget_tokens
    const content = body.messages[0].content;
    expect(content.filter((b: { type: string }) => b.type === "image")).toHaveLength(3);
    expect(content.at(-1).text).toContain("quiet-luxury");
    expect(body.system).toMatch(/Never comment on anyone's body/);
  });

  it("returns a cleaned-up summary (hex codes normalized)", async () => {
    const { analyzer, logs } = stub(200, message("end_turn", JSON.stringify(goodAnswer)));
    const result = await analyzer.analyze({ images, answers });
    expect(result).toEqual({
      kind: "summary",
      summary: {
        ...goodAnswer,
        palette: [
          { name: "Cream", hex: "#F3EDE2" },
          { name: "Charcoal", hex: "#36393B" },
          { name: "Camel", hex: "#C8A27A" },
        ],
      },
    });
    expect(logs.join("\n")).toMatch(/in=5000 out=900/);
  });

  it("reports a refusal as refused (not a technical failure)", async () => {
    const { analyzer } = stub(200, message("refusal", ""));
    expect(await analyzer.analyze({ images, answers })).toEqual({ kind: "refused" });
  });

  it("reports billed answers SOLA can't use as unusable (so the slot is not refunded)", async () => {
    const unusable = { kind: "unusable", reason: expect.any(String) };
    expect(await stub(200, message("max_tokens", "{")).analyzer.analyze({ images, answers })).toEqual(unusable);
    expect(await stub(200, message("end_turn", "not json")).analyzer.analyze({ images, answers })).toEqual(unusable);
    const bad = { ...goodAnswer, palette: [{ name: "Cream", hex: "nope" }] };
    expect(await stub(200, message("end_turn", JSON.stringify(bad))).analyzer.analyze({ images, answers })).toEqual(unusable);
  });

  it("throws (refundable) only when no answer came back", async () => {
    await expect(stub(529, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }).analyzer.analyze({ images, answers })).rejects.toBeInstanceOf(
      StyleAnalysisUnavailable,
    );
  });

  it("maps API errors to a technical failure and never logs the key", async () => {
    const { analyzer, logs } = stub(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
    await expect(analyzer.analyze({ images, answers })).rejects.toThrow("API key rejected");
    expect(logs.join("\n")).not.toContain(FAKE_KEY);
  });
});
