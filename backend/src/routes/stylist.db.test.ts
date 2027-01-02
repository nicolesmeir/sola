import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AiBudgetExhausted } from "../ai/spend-guard.js";
import { createFakeStylist, StylistUnavailable, type Stylist } from "../ai/stylist/agent.js";
import { createApp } from "../app.js";
import { CLIENT_IP_HEADER, createAuth } from "../auth.js";
import { aiCallsToday } from "../db/repos/ai-usage.js";
import { addItem } from "../db/repos/wardrobe.js";
import type { Category } from "../domain/wardrobe.js";
import { createMemoryStorage, newPhotoKey } from "../storage/photos.js";
import { createTestDb, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { createFakeWeatherClient } from "../weather/weather.js";
import { STYLIST_COPY } from "./stylist.js";

const ORIGIN = "http://localhost:3000";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose JSON for assertions
type Json = any;

describe.skipIf(!TEST_DATABASE_URL)("AI stylist (real Postgres, restricted role)", () => {
  let db: TestDb;
  let auth: ReturnType<typeof createAuth>;
  const storage = createMemoryStorage();

  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
    auth = createAuth({ db: db.app!, secret: randomBytes(32).toString("hex"), baseURL: ORIGIN });
  });
  afterAll(async () => db?.cleanup());

  const appWith = (stylist: Stylist | null, opts: { outfitGlobalDailyLimit?: number; aiTestCounters?: boolean } = {}) =>
    createApp({
      auth,
      db: db.app!,
      trustedOrigin: ORIGIN,
      storage,
      analyzer: null,
      aiGlobalDailyLimit: 40,
      tagger: null,
      tagGlobalDailyLimit: 400,
      aiTestCounters: opts.aiTestCounters ?? false,
      stylist,
      weather: createFakeWeatherClient(),
      outfitGlobalDailyLimit: opts.outfitGlobalDailyLimit ?? 60,
    });

  const headers = (cookie?: string) => ({
    origin: ORIGIN,
    [CLIENT_IP_HEADER]: `10.5.${randomBytes(1)[0]}.${randomBytes(1)[0]}`,
    "content-type": "application/json",
    ...(cookie ? { cookie } : {}),
  });
  const call = (a: ReturnType<typeof createApp>, cookie: string, path: string, init: { method?: string; body?: unknown } = {}) =>
    a.request(path, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: headers(cookie),
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });

  /** A student who finished onboarding, with the given pieces in her wardrobe. */
  async function student(a: ReturnType<typeof createApp>, pieces: Category[] = ["top", "bottom", "shoes", "outerwear"], done = true) {
    const email = `st.${randomBytes(4).toString("hex")}@example.test`;
    const res = await a.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ name: "Maya", email, password: "correct-horse-1" }),
    });
    const cookie = res.headers.getSetCookie().find((h) => h.startsWith("sola.session_token="))!.split(";")[0];
    const id = ((await (await call(a, cookie, "/api/auth/get-session")).json()) as Json).user.id as string;
    if (done) await db.owner.query("update profiles set onboarding_step = 'done' where id = $1", [id]);
    const items: Record<string, string> = {};
    for (const c of pieces) {
      const key = newPhotoKey("wardrobe", id);
      await storage.put(key, Buffer.from("jpeg"));
      const item = await addItem(db.app!, id, { imagePath: key, category: c, colors: ["black"], name: `My ${c}`, aiTagged: false }, 100);
      items[c] = item!.id;
    }
    return { cookie, id, items };
  }
  const ask = (a: ReturnType<typeof createApp>, cookie: string, message: string) => call(a, cookie, "/api/stylist/outfits", { body: { message } });

  it("only finished students can ask; empty or overlong requests are refused", async () => {
    const a = appWith(createFakeStylist());
    const early = await student(a, ["top", "bottom", "shoes"], false);
    expect(((await (await ask(a, early.cookie, "class")).json()) as Json).error).toBe(STYLIST_COPY.notReady);
    const s = await student(a);
    expect((await ask(a, s.cookie, "   ")).status).toBe(400);
    expect((await ask(a, s.cookie, "x".repeat(501))).status).toBe(400);
  });

  it("outfits from her own wardrobe, with weather, saved and logged", async () => {
    const fake = createFakeStylist();
    const a = appWith(fake);
    const s = await student(a);
    await call(a, s.cookie, "/api/profile/location", { method: "PUT", body: { city: "Tel Aviv", lat: 32.08, lon: 34.78 } });
    const res = (await (await ask(a, s.cookie, "Something comfortable for class, two options")).json()) as Json;
    expect(res.kind).toBe("outfits");
    expect(res.weather).toMatchObject({ city: "Tel Aviv", minC: 14, maxC: 21 });
    expect(res.outfits).toHaveLength(1); // one top × one bottom: only one distinct base
    expect(res.outfits[0].items.map((i: Json) => i.id)).toEqual([s.items.top, s.items.bottom, s.items.shoes]);
    expect(res.outfits[0].items[0].url).toMatch(/^\/photos\/wardrobe\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/);
    expect(res.requestsLeft).toBe(7);

    const { rows } = await db.owner.query("select status, weather->>'city' as city from outfit_requests where user_id = $1", [s.id]);
    expect(rows).toEqual([{ status: "success", city: "Tel Aviv" }]);
    const ev = await db.owner.query("select name from events where user_id = $1 order by id", [s.id]);
    expect(ev.rows.map((r) => r.name)).toEqual(["outfit_request_success"]);

    // Select it: metric event with request → selection time.
    expect((await call(a, s.cookie, `/api/outfits/${res.outfits[0].id}/select`, { body: {} })).status).toBe(200);
    const sel = await db.owner.query("select props from events where user_id = $1 and name = 'outfit_selected'", [s.id]);
    expect(sel.rows[0].props).toMatchObject({ outfit_id: res.outfits[0].id, request_id: res.requestId });
    expect(typeof sel.rows[0].props.seconds_since_request).toBe("number");
  });

  it("an incomplete wardrobe gets an honest answer without any AI call or cost", async () => {
    const fake = createFakeStylist();
    const a = appWith(fake);
    const s = await student(a, ["top", "bottom"]);
    const res = (await (await ask(a, s.cookie, "dinner tonight")).json()) as Json;
    expect(res).toMatchObject({ kind: "insufficient", missing: ["shoes"], requestsLeft: 8 });
    expect(res.message).toMatch(/I need shoes/);
    expect(fake.calls).toBe(0);
  });

  it("never shows invented items: outfits with unknown ids are dropped (billed, not refunded)", async () => {
    const liar: Stylist = {
      style: async () => ({
        kind: "answer",
        weather: null,
        answer: { message: "Try these.", missing: [], outfits: [{ title: "Dream", item_ids: ["11111111-1111-1111-1111-111111111111"], explanation: "x" }] },
      }),
    };
    const a = appWith(liar);
    const s = await student(a);
    const res = await ask(a, s.cookie, "class");
    expect(res.status).toBe(502);
    expect(((await res.json()) as Json).error).toBe(STYLIST_COPY.noValid);
    const { rows } = await db.owner.query("select count(*)::int as n from outfits where user_id = $1", [s.id]);
    expect(rows[0].n).toBe(0);
    expect(await aiCallsToday(db.app!, s.id, { feature: "outfits", test: false })).toBe(1);
  });

  it("long explanations end at a sentence or a whole word, never mid-word (live regression)", async () => {
    const realCutOff =
      "Your cream ribbed knit sweater with the grey pleated tailored trousers is relaxed but still polished enough for two seminars, and the black leather penny loafers keep you comfortable all day. The camel double-breasted trench handles the cool morning, and your brown leather tote has room for your notebooks.";
    let ids: Record<string, string> = {};
    const verbose: Stylist = {
      style: async () => ({
        kind: "answer",
        weather: null,
        answer: {
          message: `Here you go. ${"A very long introduction ".repeat(20)}`,
          missing: [],
          outfits: [{ title: "Seminar Quiet Luxury", item_ids: [ids.top, ids.bottom, ids.shoes], explanation: realCutOff }],
        },
      }),
    };
    const a = appWith(verbose);
    const s = await student(a);
    ids = s.items;
    const res = (await (await ask(a, s.cookie, "class")).json()) as Json;
    const text = res.outfits[0].explanation as string;
    expect(text.length).toBeLessThanOrEqual(300);
    expect(text).toMatch(/all day\.$/);
    expect(res.message.length).toBeLessThanOrEqual(300);
    // Whole words + "…": the last word is a complete word of the original.
    expect(res.message).toMatch(/^Here you go\. .*…$/);
    expect(["A", "very", "long", "introduction"]).toContain(res.message.slice(0, -1).split(" ").at(-1));
  });

  it("off without a key: an honest message, nothing used", async () => {
    const a = appWith(null);
    const s = await student(a);
    const res = await ask(a, s.cookie, "class");
    expect(res.status).toBe(503);
    expect(((await res.json()) as Json).error).toBe(STYLIST_COPY.off);
    expect(((await (await call(a, s.cookie, "/api/stylist")).json()) as Json)).toMatchObject({ available: false, requestsLeft: 8, missingForOutfits: [] });
  });

  describe("safeguards", () => {
    it("8 requests per student per day; a failed call (nothing billed) is refunded", { timeout: 180_000 }, async () => {
      let fail = true;
      const flaky: Stylist = {
        style: async (r, ctx) => {
          if (fail) throw new StylistUnavailable("outage");
          return createFakeStylist().style(r, ctx);
        },
      };
      const a = appWith(flaky);
      const s = await student(a);
      const failed = await ask(a, s.cookie, "class");
      expect(failed.status).toBe(503);
      expect(((await failed.json()) as Json).requestsLeft).toBe(8);
      fail = false;
      for (let i = 0; i < 8; i++) expect((await ask(a, s.cookie, `class ${i}`)).status).toBe(200);
      const limited = await ask(a, s.cookie, "one more");
      expect(limited.status).toBe(429);
      expect(((await limited.json()) as Json).error).toBe(STYLIST_COPY.userLimit);
    });

    it.each(["app-cap", "provider-limit"] as const)("refused for money reasons (%s): a calm \"temporarily unavailable\", and the daily request is given back", async (reason) => {
      const broke: Stylist = { style: async () => Promise.reject(new AiBudgetExhausted(reason)) };
      const a = appWith(broke);
      const s = await student(a);
      const res = await ask(a, s.cookie, "class");
      expect(res.status).toBe(503);
      expect((await res.json()) as Json).toMatchObject({ error: STYLIST_COPY.budget, requestsLeft: 8 });
    });

    it("the global limit, and fake-AI runs counted apart from live students", async () => {
      const blocked = appWith(createFakeStylist(), { outfitGlobalDailyLimit: 0 });
      const s = await student(blocked);
      expect(((await (await ask(blocked, s.cookie, "class")).json()) as Json).error).toBe(STYLIST_COPY.globalLimit);
      const test = appWith(createFakeStylist(), { aiTestCounters: true });
      expect((await ask(test, s.cookie, "class")).status).toBe(200);
      expect(await aiCallsToday(db.app!, s.id, { feature: "outfits", test: true })).toBe(1);
      expect(await aiCallsToday(db.app!, s.id, { feature: "outfits", test: false })).toBe(0);
    });
  });

  describe("weather location", () => {
    it("validates, saves and clears the city; searches places", async () => {
      const a = appWith(null);
      const s = await student(a);
      for (const bad of [{}, { city: "X", lat: 91, lon: 0 }, { city: "", lat: 1, lon: 1 }, { city: "X", lat: 1, lon: 1, extra: 1 }]) {
        expect((await call(a, s.cookie, "/api/profile/location", { method: "PUT", body: bad })).status, JSON.stringify(bad)).toBe(400);
      }
      expect(((await (await call(a, s.cookie, "/api/stylist")).json()) as Json).today).toBeNull(); // no city yet
      const saved = (await (await call(a, s.cookie, "/api/profile/location", { method: "PUT", body: { city: "Haifa, Israel", lat: 32.8, lon: 34.99 } })).json()) as Json;
      expect(saved.today).toMatchObject({ minC: 14, maxC: 21, conditions: "partly cloudy" }); // shown right after choosing
      const status = (await (await call(a, s.cookie, "/api/stylist")).json()) as Json;
      expect(status.location).toEqual({ city: "Haifa, Israel", lat: 32.8, lon: 34.99 });
      expect(status.today).toMatchObject({ minC: 14, maxC: 21, conditions: "partly cloudy" });
      const cleared = (await (await call(a, s.cookie, "/api/profile/location", { method: "PUT", body: { clear: true } })).json()) as Json;
      expect(cleared).toEqual({ location: null, today: null });
      const after = (await (await call(a, s.cookie, "/api/stylist")).json()) as Json;
      expect(after.location).toBeNull();
      expect(after.today).toBeNull();
      expect(((await (await call(a, s.cookie, "/api/weather/places?q=Tel")).json()) as Json).places[0].name).toBe("Tel Aviv");
      expect(((await (await call(a, s.cookie, "/api/weather/places?q=T")).json()) as Json).places).toEqual([]);
    });
  });

  describe("cross-account isolation", () => {
    it("today's weather follows each student's own city", async () => {
      const asked: number[][] = [];
      const fake = createFakeWeatherClient();
      const spyWeather = { ...fake, forecast: async (lat: number, lon: number) => (asked.push([lat, lon]), fake.forecast(lat, lon)) };
      const a = createApp({
        auth, db: db.app!, trustedOrigin: ORIGIN, storage, analyzer: null, aiGlobalDailyLimit: 40, tagger: null,
        tagGlobalDailyLimit: 400, aiTestCounters: false, stylist: null, weather: spyWeather, outfitGlobalDailyLimit: 60,
      });
      const maya = await student(a);
      const noa = await student(a);
      await call(a, maya.cookie, "/api/profile/location", { method: "PUT", body: { city: "Haifa, Israel", lat: 32.8, lon: 34.99 } });
      asked.length = 0;
      expect(((await (await call(a, noa.cookie, "/api/stylist")).json()) as Json).today).toBeNull();
      expect(asked).toEqual([]); // Noa has no city: Maya's city is never used for her
      await call(a, noa.cookie, "/api/profile/location", { method: "PUT", body: { city: "Eilat, Israel", lat: 29.56, lon: 34.95 } });
      asked.length = 0;
      await call(a, maya.cookie, "/api/stylist");
      expect(asked).toEqual([[32.8, 34.99]]);
    });

    it("a student can't select another student's outfit, and the agent only sees her own pieces", async () => {
      let seen: string[] = [];
      const spy: Stylist = {
        style: async (r, ctx) => {
          seen = ctx.items.map((i) => i.id);
          return createFakeStylist().style(r, ctx);
        },
      };
      const a = appWith(spy);
      const maya = await student(a);
      const noa = await student(a);
      const res = (await (await ask(a, maya.cookie, "class")).json()) as Json;
      expect(seen.sort()).toEqual(Object.values(maya.items).sort());
      expect((await call(a, noa.cookie, `/api/outfits/${res.outfits[0].id}/select`, { body: {} })).status).toBe(404);
      expect((await call(a, noa.cookie, "/api/outfits/not-a-uuid/select", { body: {} })).status).toBe(404);
      const { rows } = await db.owner.query("select selected from outfits where id = $1", [res.outfits[0].id]);
      expect(rows[0].selected).toBe(false);
    });
  });
});
