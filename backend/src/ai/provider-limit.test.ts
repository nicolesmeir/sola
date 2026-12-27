/** Anthropic's own spending limits end in SOLA's honest "budget used up" path, not "try again". */
import { describe, expect, it, vi } from "vitest";
import { createClaudeClothingTagger, TaggingUnavailable } from "./clothing-tagger.js";
import { AiBudgetExhausted, isProviderSpendLimit } from "./spend-guard.js";
import { createClaudeStyleAnalyzer, StyleAnalysisUnavailable } from "./style-analyzer.js";
import { createClaudeStylist, StylistUnavailable } from "./stylist/agent.js";
import type { StylistContext } from "./stylist/tools.js";
import { createFakeWeatherClient } from "../weather/weather.js";

const FAKE_KEY = ["sk", "ant", "test", "q".repeat(40)].join("-");
const WORKSPACE_LIMIT = {
  status: 400,
  body: { type: "error", error: { type: "invalid_request_error", message: "You have reached your specified workspace API usage limits. You will regain access on 2027-01-01 at 00:00 UTC." } },
};
const ORG_CAP = {
  status: 429,
  body: { type: "error", error: { type: "rate_limit_error", message: "Spend limit reached.", details: { error_code: "enforced_spend_limit_reached" } } },
};
const NO_CREDIT = {
  status: 400,
  body: { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits." } },
};
const OTHER_400 = { status: 400, body: { type: "error", error: { type: "invalid_request_error", message: "messages: field required" } } };

const stub = (r: { status: number; body: unknown }) =>
  vi.fn(async () => new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json", "request-id": "req" } })) as unknown as typeof globalThis.fetch;

const ctx: StylistContext = {
  items: [{ id: "t1", name: "Cream sweater", category: "top", colors: ["cream"] }],
  style: { answers: {}, summary: null },
  location: null,
  weather: createFakeWeatherClient(),
  today: "2026-12-27",
};
const opts = (r: { status: number; body: unknown }) => ({ fetch: stub(r), log: () => {} });

describe("Anthropic spending limits", () => {
  it.each([
    ["workspace monthly limit", WORKSPACE_LIMIT],
    ["organization monthly cap", ORG_CAP],
    ["prepaid credit used up", NO_CREDIT],
  ])("%s: stylist, style analysis and tagging all report the budget as used up", async (_, refusal) => {
    await expect(createClaudeStylist(FAKE_KEY, opts(refusal)).style("class", ctx)).rejects.toBeInstanceOf(AiBudgetExhausted);
    await expect(createClaudeStyleAnalyzer(FAKE_KEY, opts(refusal)).analyze({ images: [], answers: {} })).rejects.toBeInstanceOf(AiBudgetExhausted);
    await expect(createClaudeClothingTagger(FAKE_KEY, opts(refusal)).tag(Buffer.from("jpeg"))).rejects.toBeInstanceOf(AiBudgetExhausted);
  });

  it("other errors are still temporary failures", async () => {
    await expect(createClaudeStylist(FAKE_KEY, opts(OTHER_400)).style("class", ctx)).rejects.toBeInstanceOf(StylistUnavailable);
    await expect(createClaudeStyleAnalyzer(FAKE_KEY, opts(OTHER_400)).analyze({ images: [], answers: {} })).rejects.toBeInstanceOf(StyleAnalysisUnavailable);
    await expect(createClaudeClothingTagger(FAKE_KEY, opts(OTHER_400)).tag(Buffer.from("jpeg"))).rejects.toBeInstanceOf(TaggingUnavailable);
    expect(isProviderSpendLimit(new Error("usage limits"))).toBe(false); // only real API errors count
  });
});
