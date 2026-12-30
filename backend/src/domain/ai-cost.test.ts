import { describe, expect, it } from "vitest";
import { costMicroUsd, estimateInputTokens, isPricedModel, usd, worstCaseMicroUsd } from "./ai-cost.js";

describe("costMicroUsd (prices verified 2026-12-26)", () => {
  it("matches the real calls from the live tests", () => {
    // Opus stylist, 2026-12-24: in=4874 out=843 → $0.036
    expect(costMicroUsd("claude-opus-5-5", 4874, 843)).toBe(36_356);
    // Haiku stylist, 2026-12-26: in=4972 out=957 → $0.00098
    expect(costMicroUsd("claude-haiku-5-5", 4972, 957)).toBe(976); // 975.7 rounded up
    // Haiku tag: about $0.00013
    expect(costMicroUsd("claude-haiku-5-5", 1049, 45)).toBe(128);
  });

  it("refuses a model without a price (no silent zero)", () => {
    expect(() => costMicroUsd("claude-unknown", 1, 1)).toThrow(/No price/);
    expect(isPricedModel("claude-opus-5-5")).toBe(true);
    expect(isPricedModel("toString")).toBe(false);
  });

  it("formats dollars", () => {
    expect(usd(36_356)).toBe("$0.0364");
  });
});

describe("worst-case estimate before a call", () => {
  const text = (chars: number) => "x".repeat(chars);

  it("counts every image at its maximum size and generously counts text", () => {
    const params = {
      system: text(3000),
      messages: [{ content: [{ type: "image" }, { type: "image" }, { type: "text", text: text(300) }] }],
    };
    const estimate = estimateInputTokens(params);
    expect(estimate).toBeGreaterThanOrEqual(500 + 1000 + 2 * 1600 + 100);
  });

  it("includes all allowed output tokens, so a real call never costs more", () => {
    const params = { system: text(6000), messages: [{ content: text(2000) }], max_tokens: 3000 };
    const worst = worstCaseMicroUsd("claude-haiku-5-5", params);
    // ~2,000 real input tokens + 3,000 output at Haiku prices is about $0.0017.
    expect(worst).toBeGreaterThan(costMicroUsd("claude-haiku-5-5", 2000, 3000));
    expect(worstCaseMicroUsd("claude-opus-5-5", params) / worst).toBeCloseTo(40, 0); // Opus is 40× Haiku
  });

  it("counts tool results inside the conversation", () => {
    const withTools = estimateInputTokens({ messages: [{ content: [{ type: "tool_result", content: text(3000) }] }] });
    const without = estimateInputTokens({ messages: [{ content: [] }] });
    expect(withTools - without).toBeGreaterThanOrEqual(1000);
  });
});
