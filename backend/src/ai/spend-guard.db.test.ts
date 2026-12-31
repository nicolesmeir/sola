import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { worstCaseMicroUsd } from "../domain/ai-cost.js";
import { releaseSpend, reserveSpend, settleSpend, spentMicroUsd } from "../db/repos/ai-spend.js";
import { createTestDb, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { AiBudgetExhausted, createSpendGuard } from "./spend-guard.js";

/** A small Haiku-sized request: its worst case is about $0.0012. */
const PARAMS = { model: "claude-haiku-5-5", max_tokens: 2000, system: "Style her.", messages: [{ role: "user", content: "Something for class" }] };
const WORST = worstCaseMicroUsd(PARAMS.model, PARAMS);
const answer = (input: number, output: number) => ({ usage: { input_tokens: input, output_tokens: output }, content: "ok" });

describe.skipIf(!TEST_DATABASE_URL)("persistent AI budget (real Postgres, restricted role)", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
  });
  afterAll(async () => db?.cleanup());
  beforeEach(async () => {
    await db.owner.query("delete from ai_spend");
  });

  const guard = (budgetUsd: number, test = false) =>
    createSpendGuard(db.app!, { budgetUsd, test, feature: "outfits", log: () => {} });

  it("a call within budget is made and settled to its real cost", async () => {
    const call = vi.fn().mockResolvedValue(answer(4972, 957));
    const res = await guard(1).run(PARAMS, call);
    expect(res).toMatchObject({ content: "ok" });
    expect(call).toHaveBeenCalledTimes(1);
    expect(await spentMicroUsd(db.app!, false)).toBe(976); // the real Haiku test cost, not the worst case
    const { rows } = await db.owner.query("select feature, model, input_tokens, output_tokens, cost_microusd, settled_at from ai_spend");
    expect(rows).toMatchObject([{ feature: "outfits", model: "claude-haiku-5-5", input_tokens: 4972, output_tokens: 957, cost_microusd: "976" }]);
    expect(rows[0].settled_at).not.toBeNull();
  });

  it("refuses a call that could pass the budget, without calling Claude", async () => {
    const budgetUsd = (976 + WORST - 1) / 1e6; // one real call fits, then the next worst case doesn't
    await guard(budgetUsd).run(PARAMS, async () => answer(4972, 957));
    const call = vi.fn();
    await expect(guard(budgetUsd).run(PARAMS, call)).rejects.toMatchObject({ reason: "app-cap" });
    await expect(guard(budgetUsd).run(PARAMS, call)).rejects.toBeInstanceOf(AiBudgetExhausted);
    expect(call).not.toHaveBeenCalled();
    expect(await spentMicroUsd(db.app!, false)).toBe(976);
  });

  it("gives the reservation back when no answer came back (not billed)", async () => {
    await expect(guard(1).run(PARAMS, async () => Promise.reject(new Error("overloaded")))).rejects.toThrow("overloaded");
    expect(await spentMicroUsd(db.app!, false)).toBe(0);
    expect((await db.owner.query("select count(*)::int as n from ai_spend")).rows[0].n).toBe(0);
  });

  it("counts a running call at its worst case, so parallel calls can't jointly overshoot", async () => {
    const budgetMicroUsd = 3 * WORST;
    const ids = await Promise.all(
      Array.from({ length: 10 }, () => reserveSpend(db.app!, { feature: "outfits", model: PARAMS.model, test: false, worstMicroUsd: WORST, budgetMicroUsd })),
    );
    expect(ids.filter((id) => id !== null)).toHaveLength(3);
    expect(await spentMicroUsd(db.app!, false)).toBe(3 * WORST);
    // Settling to the real (smaller) cost frees room for more calls.
    for (const id of ids.filter((x): x is number => x !== null)) await settleSpend(db.app!, id, { inputTokens: 10, outputTokens: 10, costMicroUsd: 6 });
    expect(await spentMicroUsd(db.app!, false)).toBe(18);
  });

  it("a settled call is never released by mistake", async () => {
    const id = (await reserveSpend(db.app!, { feature: "tag", model: PARAMS.model, test: false, worstMicroUsd: 500, budgetMicroUsd: 1e6 }))!;
    await settleSpend(db.app!, id, { inputTokens: 1049, outputTokens: 45, costMicroUsd: 128 });
    await releaseSpend(db.app!, id);
    expect(await spentMicroUsd(db.app!, false)).toBe(128);
  });

  it("fake-AI test runs are counted apart from the real budget", async () => {
    await guard(1, true).run(PARAMS, async () => answer(4972, 957));
    expect(await spentMicroUsd(db.app!, true)).toBe(976);
    expect(await spentMicroUsd(db.app!, false)).toBe(0);
  });

  it("the app role can use the ledger but not change its schema", async () => {
    await expect(db.app!.query("alter table ai_spend add column x int")).rejects.toThrow();
    await expect(db.app!.query("drop table ai_spend")).rejects.toThrow();
  });
});
