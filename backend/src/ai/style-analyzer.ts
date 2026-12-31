/**
 * Style analysis with Claude (server-side only; the API key never leaves the backend).
 *
 * Tests, CI and local E2E use createFakeStyleAnalyzer(), which never calls the paid API.
 * Deployed environments refuse the fake (assertFakesAllowed in config.ts).
 */
import Anthropic from "@anthropic-ai/sdk";
import { AiBudgetExhausted, guarded, type SpendGuard } from "./spend-guard.js";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { styleAnalysisOutput, toStyleSummary, type StyleSummary } from "../domain/style-summary.js";
import { safeErrorSummary } from "../log.js";
import { STYLE_ANALYSIS_SYSTEM, styleAnalysisUserText } from "./prompts/style-analysis.js";

/** Verified 2026-12-21 against Anthropic's models overview: images + structured outputs. */
export const STYLE_MODEL = "claude-opus-5-5";

/**
 * Upper bound on output (thinking + answer). Caps the worst-case cost of one analysis
 * at about $0.12 of output at Opus 5.5's $20/MTok; a typical answer uses far less.
 */
const MAX_OUTPUT_TOKENS = 6000;

export type StyleInput = { images: Buffer[]; answers: Record<string, readonly string[]> };
/**
 * "refused" and "unusable" (cut off, not JSON, didn't fit SOLA's format) came back from
 * Claude and were billed, so they use up the student's analysis like a real answer.
 */
export type StyleResult =
  | { kind: "summary"; summary: StyleSummary }
  | { kind: "refused" }
  | { kind: "unusable"; reason: string };

/**
 * No answer came back (network, outage, rate limit, rejected key), so nothing was billed:
 * the only case in which the student's daily slot is refunded.
 */
export class StyleAnalysisUnavailable extends Error {}

export interface StyleAnalyzer {
  analyze(input: StyleInput): Promise<StyleResult>;
}

export function createClaudeStyleAnalyzer(
  apiKey: string,
  {
    log = console.error,
    fetch,
    spend,
  }: { log?: (msg: string) => void; fetch?: typeof globalThis.fetch; spend?: SpendGuard } = {},
): StyleAnalyzer {
  // `fetch` is only passed by unit tests (a stub: no network, no cost).
  const client = new Anthropic({ apiKey, timeout: 150_000, maxRetries: 1, ...(fetch ? { fetch } : {}) });
  return {
    async analyze({ images, answers }) {
      let res;
      try {
        const params = {
          model: STYLE_MODEL,
          max_tokens: MAX_OUTPUT_TOKENS,
          system: STYLE_ANALYSIS_SYSTEM,
          // Opus 5.5 always thinks (adaptive); effort sets how much.
          output_config: { effort: "medium" as const, format: zodOutputFormat(styleAnalysisOutput) },
          messages: [
            {
              role: "user" as const,
              content: [
                ...images.map((img) => ({
                  type: "image" as const,
                  source: { type: "base64" as const, media_type: "image/jpeg" as const, data: img.toString("base64") },
                })),
                { type: "text" as const, text: styleAnalysisUserText(images.length, answers) },
              ],
            },
          ],
        };
        res = await guarded(spend, params, () => client.messages.create(params));
      } catch (err) {
        if (err instanceof AiBudgetExhausted) throw err;
        const kind =
          err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError
            ? "API key rejected"
            : err instanceof Anthropic.RateLimitError
              ? "rate limited or spend limit reached"
              : err instanceof Anthropic.APIConnectionError
                ? "connection failed"
                : "request failed";
        log(`[ai] style analysis ${kind}: ${safeErrorSummary(err)}`);
        throw new StyleAnalysisUnavailable(kind);
      }

      // Usage only (token counts), never content.
      log(`[ai] style analysis done: stop=${res.stop_reason} in=${res.usage.input_tokens} out=${res.usage.output_tokens}`);
      if (res.stop_reason === "refusal") return { kind: "refused" };
      if (res.stop_reason !== "end_turn") return { kind: "unusable", reason: `stopped: ${res.stop_reason}` };

      // Checked only after stop_reason: a refusal or cut-off answer isn't valid JSON.
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return { kind: "unusable", reason: "answer was not JSON" };
      }
      const output = styleAnalysisOutput.safeParse(json);
      const summary = output.success ? toStyleSummary(output.data) : null;
      if (!summary) return { kind: "unusable", reason: "answer did not fit the summary format" };
      return { kind: "summary", summary };
    },
  };
}

/** Deterministic stand-in for tests and local E2E. Never calls any API. */
export function createFakeStyleAnalyzer(): StyleAnalyzer & { calls: number } {
  const fake = {
    calls: 0,
    async analyze({ images }: StyleInput): Promise<StyleResult> {
      fake.calls += 1;
      return {
        kind: "summary",
        summary: {
          aesthetic: "Quiet Luxury & Soft Tailoring",
          palette: [
            { name: "Cream", hex: "#F3EDE2" },
            { name: "Charcoal", hex: "#36393B" },
            { name: "Camel", hex: "#C8A27A" },
            { name: "Champagne", hex: "#E9DCC3" },
          ],
          key_formulas: ["Relaxed knitwear paired with structured wide-leg trousers."],
          summary: `From your ${images.length} looks, you're drawn to calm neutrals, soft knits and clean tailoring that feel effortless between lectures and evenings out.`,
        },
      };
    },
  };
  return fake;
}
