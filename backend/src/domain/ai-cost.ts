/**
 * What each Claude call costs, for the persistent AI budget (ai_spend). Prices verified in
 * Anthropic's pricing page on 2026-12-26 (prompts up to 100,000 tokens). Dollars per
 * million tokens equal micro-dollars per token, so costs are kept in integer micro-dollars.
 */
export const PRICES = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
} as const;
export type PricedModel = keyof typeof PRICES;

export function isPricedModel(model: string): model is PricedModel {
  return Object.hasOwn(PRICES, model);
}

/** Actual cost of a finished call, rounded up to a whole micro-dollar. */
export function costMicroUsd(model: string, inputTokens: number, outputTokens: number): number {
  if (!isPricedModel(model)) throw new Error(`No price for model ${model}`);
  const p = PRICES[model];
  return Math.ceil(inputTokens * p.input + outputTokens * p.output);
}

/** Upper bound for one image after SOLA's downscaling (≤ 1024 px long edge ≈ 1,400 tokens). */
const IMAGE_TOKENS = 1600;
/** Generous: real text averages about 4 characters per token. */
const CHARS_PER_TOKEN = 3;
const OVERHEAD_TOKENS = 500;

const textTokens = (value: unknown) => Math.ceil(JSON.stringify(value ?? "").length / CHARS_PER_TOKEN);

type Block = { type?: string; [k: string]: unknown };

function contentTokens(content: unknown): number {
  if (typeof content === "string") return textTokens(content);
  if (!Array.isArray(content)) return textTokens(content);
  return (content as Block[]).reduce((sum, block) => {
    if (block?.type === "image") return sum + IMAGE_TOKENS;
    if (block?.type === "tool_result") return sum + contentTokens(block.content);
    return sum + textTokens(block);
  }, 0);
}

/**
 * A safe over-estimate of a request's input tokens, made before the call: system prompt,
 * tools, output format and every message (images counted at their maximum size).
 */
export function estimateInputTokens(params: {
  system?: unknown;
  tools?: unknown;
  output_config?: unknown;
  messages: readonly { content: unknown }[];
}): number {
  return (
    OVERHEAD_TOKENS +
    textTokens(params.system) +
    textTokens(params.tools) +
    textTokens(params.output_config) +
    params.messages.reduce((sum, m) => sum + contentTokens(m.content), 0)
  );
}

/** The most a call can cost: estimated input plus every allowed output token. */
export function worstCaseMicroUsd(
  model: string,
  params: Parameters<typeof estimateInputTokens>[0] & { max_tokens: number },
): number {
  return costMicroUsd(model, estimateInputTokens(params), params.max_tokens);
}

export const usd = (micro: number) => `$${(micro / 1e6).toFixed(4)}`;
