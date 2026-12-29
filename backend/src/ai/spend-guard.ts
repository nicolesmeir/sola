/**
 * Persistent AI spending safeguard (user decision 2026-12-26), in addition to the daily
 * limits: every Claude call goes through `run`, which
 *   1. reserves the call's worst-case cost (estimated input + max_tokens of output) and
 *      refuses the call with AiBudgetExhausted if the pilot budget would be passed;
 *   2. settles the reservation to the real cost from the response's token usage;
 *   3. releases it if no answer came back (an unbilled failure).
 * The budget is AI_TOTAL_BUDGET_USD, the money SOLA may still spend from the Anthropic
 * balance (balance minus the verification reserve). Anthropic's own spend limit and the
 * disabled auto-reload stay in place as the last line of defence.
 */
import Anthropic from "@anthropic-ai/sdk";
import { costMicroUsd, usd, worstCaseMicroUsd } from "../domain/ai-cost.js";
import { releaseSpend, reserveSpend, settleSpend, spentMicroUsd, type AiFeature } from "../db/repos/ai-spend.js";
import type { TxDb } from "../db/repos/ai-usage.js";
import { safeErrorSummary } from "../log.js";

/**
 * Why an AI call was refused for money reasons. Only for logs and tests: students always get
 * a calm "temporarily unavailable" message, never budgets, amounts or providers.
 * - app-cap: SOLA's own AI_TOTAL_BUDGET_USD for this environment would be passed.
 * - provider-limit: Anthropic refused it (workspace monthly limit, organization cap or balance).
 */
export type BudgetReason = "app-cap" | "provider-limit";

/** An AI call was refused for money reasons: no answer came back and nothing was billed. */
export class AiBudgetExhausted extends Error {
  constructor(readonly reason: BudgetReason = "app-cap") {
    super(`AI call refused (${reason})`);
  }
}

type Params = Parameters<typeof worstCaseMicroUsd>[1] & { model: string };
type Billed = { usage: { input_tokens: number; output_tokens: number } };

export interface SpendGuard {
  run<T extends Billed>(params: Params, call: () => Promise<T>): Promise<T>;
}

export function createSpendGuard(
  db: TxDb,
  { budgetUsd, test, feature, log = console.error }: { budgetUsd: number; test: boolean; feature: AiFeature; log?: (msg: string) => void },
): SpendGuard {
  const budgetMicroUsd = Math.round(budgetUsd * 1e6);
  return {
    async run<T extends Billed>(params: Params, call: () => Promise<T>): Promise<T> {
      const worstMicroUsd = worstCaseMicroUsd(params.model, params);
      const id = await reserveSpend(db, { feature, model: params.model, test, worstMicroUsd, budgetMicroUsd });
      if (id === null) {
        log(`[ai] budget: ${feature} call refused, it could pass the ${usd(budgetMicroUsd)} AI budget`);
        throw new AiBudgetExhausted("app-cap");
      }
      let res: T;
      try {
        res = await call();
      } catch (err) {
        await releaseSpend(db, id).catch((e) => log(`[ai] budget: release failed: ${safeErrorSummary(e)}`));
        throw err;
      }
      const cost = costMicroUsd(params.model, res.usage.input_tokens, res.usage.output_tokens);
      try {
        await settleSpend(db, id, { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens, costMicroUsd: cost });
        const spent = await spentMicroUsd(db, test);
        log(`[ai] budget: ${feature} ${usd(cost)}, ${usd(spent)} of ${usd(budgetMicroUsd)} used`);
      } catch (e) {
        // The reservation stays at its worst case: safe, just counts a little more.
        log(`[ai] budget: settle failed: ${safeErrorSummary(e)}`);
      }
      return res;
    },
  };
}

/**
 * Anthropic refused the call because a spending limit was reached: a workspace's monthly
 * limit (400 invalid_request_error "…reached your specified workspace API usage limits…"),
 * the organization's monthly cap (429 with error_code enforced_spend_limit_reached), or
 * an empty prepaid balance (400 "…credit balance is too low…"). Not billed.
 */
export function isProviderSpendLimit(err: unknown): boolean {
  if (!(err instanceof Anthropic.APIError)) return false;
  const text = `${err.message} ${JSON.stringify(err.error ?? "")}`;
  if (err.status === 400) return /usage limits|spend limit|credit balance is too low/i.test(text);
  if (err.status === 429) return /enforced_spend_limit_reached/.test(text);
  return false;
}

/**
 * Runs a Claude call through the guard when one is configured (always, when deployed).
 * Anthropic's own spending limits are treated like SOLA's budget: the student gets the
 * honest "budget used up" message and her daily slot back, not "try again in a moment".
 */
export async function guarded<T extends Billed>(spend: SpendGuard | undefined, params: Params, call: () => Promise<T>): Promise<T> {
  try {
    return await (spend ? spend.run(params, call) : call());
  } catch (err) {
    if (isProviderSpendLimit(err)) {
      console.error("[ai] budget: Anthropic refused the call, a workspace or credit spending limit is reached");
      throw new AiBudgetExhausted("provider-limit");
    }
    throw err;
  }
}
