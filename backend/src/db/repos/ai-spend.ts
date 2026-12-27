/**
 * The persistent AI budget (ai_spend). Not per user: one pilot-wide total, with fake-AI
 * runs (test = true) counted apart. A running call counts at its worst case until settled.
 */
import type { TxDb } from "./ai-usage.js";

export type AiFeature = "analysis" | "tag" | "outfits";

const SPENT = "select coalesce(sum(coalesce(cost_microusd, reserved_microusd)), 0)::bigint as spent from ai_spend where test = $1";

/** Spent so far (micro-dollars), running calls at their worst case. */
export async function spentMicroUsd(db: Pick<TxDb, "query">, test: boolean): Promise<number> {
  const { rows } = await db.query<{ spent: string }>(SPENT, [test]);
  return Number(rows[0].spent);
}

/**
 * Reserves a call's worst-case cost if it still fits the budget. One lock per budget, so
 * parallel calls can't jointly overshoot it. Returns the reservation id, or null if full.
 */
export async function reserveSpend(
  db: TxDb,
  r: { feature: AiFeature; model: string; test: boolean; worstMicroUsd: number; budgetMicroUsd: number },
): Promise<number | null> {
  const client = await db.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended('sola:ai-spend:' || $1::text, 0))", [String(r.test)]);
    const spent = Number((await client.query<{ spent: string }>(SPENT, [r.test])).rows[0].spent);
    if (spent + r.worstMicroUsd > r.budgetMicroUsd) {
      await client.query("rollback");
      return null;
    }
    const { rows } = await client.query<{ id: string }>(
      "insert into ai_spend (feature, model, test, reserved_microusd) values ($1, $2, $3, $4) returning id",
      [r.feature, r.model, r.test, r.worstMicroUsd],
    );
    await client.query("commit");
    return Number(rows[0].id);
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Records what the call really cost (it answered, so it was billed). */
export async function settleSpend(
  db: Pick<TxDb, "query">,
  id: number,
  usage: { inputTokens: number; outputTokens: number; costMicroUsd: number },
): Promise<void> {
  await db.query(
    "update ai_spend set input_tokens = $2, output_tokens = $3, cost_microusd = $4, settled_at = now() where id = $1",
    [id, usage.inputTokens, usage.outputTokens, usage.costMicroUsd],
  );
}

/** No answer came back (not billed): the reservation is given back. */
export async function releaseSpend(db: Pick<TxDb, "query">, id: number): Promise<void> {
  await db.query("delete from ai_spend where id = $1 and cost_microusd is null", [id]);
}
