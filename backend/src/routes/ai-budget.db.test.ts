/**
 * End to end, without paid calls: HTTP route → real Claude stylist agent → real spend
 * guard → real Postgres. Only Claude's HTTP endpoint is stubbed (fixed token usage).
 */
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createSpendGuard } from "../ai/spend-guard.js";
import { createClaudeStylist, STYLIST_MODEL } from "../ai/stylist/agent.js";
import { createApp } from "../app.js";
import { CLIENT_IP_HEADER, createAuth } from "../auth.js";
import { spentMicroUsd } from "../db/repos/ai-spend.js";
import { addItem } from "../db/repos/wardrobe.js";
import { costMicroUsd } from "../domain/ai-cost.js";
import { createMemoryStorage, newPhotoKey } from "../storage/photos.js";
import { createTestDb, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { createFakeWeatherClient } from "../weather/weather.js";
import { STYLIST_COPY } from "./stylist.js";

const ORIGIN = "http://localhost:3000";
const FAKE_KEY = ["sk", "ant", "test", "b".repeat(40)].join("-");
const USAGE = { input_tokens: 2000, output_tokens: 300 };
const PER_TURN = costMicroUsd(STYLIST_MODEL, USAGE.input_tokens, USAGE.output_tokens); // $0.00035 on Haiku

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose JSON for assertions
type Json = any;

/** A stand-in for Claude: asks for the wardrobe, then styles her own top, bottom and shoes. */
function claudeStub() {
  return vi.fn(async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Json;
    const last = body.messages.at(-1);
    const result = Array.isArray(last.content) ? last.content.find((b: Json) => b.type === "tool_result") : undefined;
    let content: Json[];
    let stop: string;
    if (result) {
      const items = JSON.parse(result.content) as { id: string; type: string }[];
      const pick = (t: string) => items.find((i) => i.type === t)!.id;
      const answer = { message: "Here you go.", outfits: [{ title: "Campus Ease", item_ids: [pick("top"), pick("bottom"), pick("shoes")], explanation: "Comfortable for class." }], missing: [] };
      content = [{ type: "text", text: JSON.stringify(answer) }];
      stop = "end_turn";
    } else {
      content = [{ type: "tool_use", id: `tu${randomBytes(3).toString("hex")}`, name: "get_wardrobe", input: { types: [] } }];
      stop = "tool_use";
    }
    const message = { id: "msg", type: "message", role: "assistant", model: body.model, content, stop_reason: stop, stop_sequence: null, usage: USAGE };
    return new Response(JSON.stringify(message), { status: 200, headers: { "content-type": "application/json", "request-id": "req" } });
  });
}

describe.skipIf(!TEST_DATABASE_URL)("AI budget end to end (real agent + guard + Postgres, stubbed Claude)", () => {
  let db: TestDb;
  let auth: ReturnType<typeof createAuth>;
  const storage = createMemoryStorage();

  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
    auth = createAuth({ db: db.app!, secret: randomBytes(32).toString("hex"), baseURL: ORIGIN, storage });
  });
  afterAll(async () => db?.cleanup());
  beforeEach(async () => {
    await db.owner.query("delete from ai_spend");
  });

  /** A backend "process" with its own guard, as after a restart or redeploy. */
  function processWith(budgetUsd: number, fetch = claudeStub()) {
    const spend = createSpendGuard(db.app!, { budgetUsd, test: false, feature: "outfits", log: () => {} });
    const stylist = createClaudeStylist(FAKE_KEY, { fetch: fetch as unknown as typeof globalThis.fetch, spend, log: () => {} });
    const app = createApp({
      auth, db: db.app!, trustedOrigin: ORIGIN, storage, analyzer: null, aiGlobalDailyLimit: 40, tagger: null,
      tagGlobalDailyLimit: 400, aiTestCounters: false, stylist, weather: createFakeWeatherClient(), outfitGlobalDailyLimit: 1000,
    });
    return { app, fetch };
  }

  const headers = (cookie?: string) => ({
    origin: ORIGIN,
    [CLIENT_IP_HEADER]: `10.4.${randomBytes(1)[0]}.${randomBytes(1)[0]}`,
    "content-type": "application/json",
    ...(cookie ? { cookie } : {}),
  });

  async function student(app: ReturnType<typeof createApp>) {
    const res = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ name: "Maya", email: `b.${randomBytes(4).toString("hex")}@example.test`, password: "correct-horse-1" }),
    });
    const cookie = res.headers.getSetCookie().find((h) => h.startsWith("sola.session_token="))!.split(";")[0];
    const id = ((await (await app.request("/api/auth/get-session", { headers: headers(cookie) })).json()) as Json).user.id as string;
    await db.owner.query("update profiles set onboarding_step = 'done' where id = $1", [id]);
    for (const category of ["top", "bottom", "shoes"] as const) {
      const key = newPhotoKey("wardrobe", id);
      await storage.put(key, Buffer.from("jpeg"));
      await addItem(db.app!, id, { imagePath: key, category, colors: ["black"], name: `My ${category}`, aiTagged: false }, 100);
    }
    return cookie;
  }
  const ask = (app: ReturnType<typeof createApp>, cookie: string) =>
    app.request("/api/stylist/outfits", { method: "POST", headers: headers(cookie), body: JSON.stringify({ message: "Something for class" }) });

  it("10 students at once against a small budget: the total never passes it, and refused students keep their request", { timeout: 180_000 }, async () => {
    const budgetUsd = 0.006; // room for only a few requests' worst cases
    const { app } = processWith(budgetUsd);
    const cookies = await Promise.all(Array.from({ length: 10 }, () => student(app)));

    const results = await Promise.all(cookies.map(async (c) => {
      const res = await ask(app, c);
      return { status: res.status, body: (await res.json()) as Json };
    }));

    // Nothing is still "running" and the recorded total is within the budget.
    expect((await db.owner.query("select count(*)::int as n from ai_spend where cost_microusd is null")).rows[0].n).toBe(0);
    const spent = await spentMicroUsd(db.app!, false);
    expect(spent).toBeLessThanOrEqual(budgetUsd * 1e6);
    // Every settled row is a real call at its real cost.
    const { rows } = await db.owner.query("select count(*)::int as n, coalesce(sum(cost_microusd), 0)::bigint as total from ai_spend");
    expect(Number(rows[0].total)).toBe(rows[0].n * PER_TURN);
    expect(spent).toBe(Number(rows[0].total));

    // Once the budget is reached, students are told so and keep their daily request.
    const refused = results.filter((r) => r.status === 503);
    expect(refused.length).toBeGreaterThan(0);
    for (const r of refused) expect(r.body).toMatchObject({ error: STYLIST_COPY.budget });
    for (const r of results) expect([200, 502, 503]).toContain(r.status);
  });

  it("the budget survives a restart; a new process refuses without calling Claude, a raised budget allows calls again", { timeout: 120_000 }, async () => {
    const budgetUsd = 0.004;
    const first = processWith(budgetUsd);
    const cookie = await student(first.app);
    let ok = 0;
    for (let i = 0; i < 6; i++) if ((await ask(first.app, cookie)).status === 200) ok++;
    expect(ok).toBeGreaterThan(0);
    const spentBefore = await spentMicroUsd(db.app!, false);

    const restarted = processWith(budgetUsd);
    const res = await ask(restarted.app, cookie);
    expect(res.status).toBe(503);
    expect(((await res.json()) as Json).error).toBe(STYLIST_COPY.budget);
    expect(restarted.fetch).not.toHaveBeenCalled(); // refused before contacting Claude
    expect(await spentMicroUsd(db.app!, false)).toBe(spentBefore);

    const raised = processWith(budgetUsd + 0.01);
    expect((await ask(raised.app, cookie)).status).toBe(200);
  });
});
