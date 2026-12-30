import { createFakeWeatherClient } from "../weather/weather.js";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { StyleAnalysisUnavailable, type StyleAnalyzer, type StyleInput, type StyleResult } from "../ai/style-analyzer.js";
import { createFakeStyleAnalyzer } from "../ai/style-analyzer.js";
import { AiBudgetExhausted } from "../ai/spend-guard.js";
import { createApp } from "../app.js";
import { CLIENT_IP_HEADER, createAuth } from "../auth.js";
import {
  acquireAnalysisLock,
  aiCallsToday,
  refundAiCall,
  releaseAnalysisLock,
  reserveAiCall,
} from "../db/repos/ai-usage.js";
import { addInspirationPhoto, getStyleState, removeInspirationPhoto, saveStyleSummary, setAnalysisSelection } from "../db/repos/inspiration.js";
import { ensureProfile } from "../db/repos/profiles.js";
import { createMemoryStorage, newInspirationKey } from "../storage/photos.js";
import { createTestDb, insertUser, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { COPY } from "./inspiration.js";

const ORIGIN = "http://localhost:3000";
const answers = { aesthetic: ["quiet-luxury"], palette: ["warm-neutrals"], silhouette: ["tailored"], occasions: ["lectures"] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose JSON for assertions
type Json = any;

/** An analyzer whose next answer each test controls. Counts calls; never touches a network. */
function scriptedAnalyzer() {
  const fake = createFakeStyleAnalyzer();
  let next: "summary" | "refused" | "unusable" | "fail" | "budget" = "summary";
  const a: StyleAnalyzer & { calls: number; lastImages: number; set(n: typeof next): void } = {
    calls: 0,
    lastImages: 0,
    set: (n) => (next = n),
    async analyze(input: StyleInput): Promise<StyleResult> {
      a.calls += 1;
      a.lastImages = input.images.length;
      if (next === "fail") throw new StyleAnalysisUnavailable("outage");
      if (next === "budget") throw new AiBudgetExhausted();
      if (next === "refused") return { kind: "refused" };
      if (next === "unusable") return { kind: "unusable", reason: "stopped: max_tokens" };
      return fake.analyze(input);
    },
  };
  return a;
}

describe.skipIf(!TEST_DATABASE_URL)("inspiration + style analysis (real Postgres, restricted role)", () => {
  let db: TestDb;
  let app: ReturnType<typeof createApp>;
  let auth: ReturnType<typeof createAuth>;
  const storage = createMemoryStorage();
  const analyzer = scriptedAnalyzer();
  let photo: Buffer;

  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
    auth = createAuth({ db: db.app!, secret: randomBytes(32).toString("hex"), baseURL: ORIGIN });
    app = createApp({ auth, db: db.app!, trustedOrigin: ORIGIN, storage, analyzer, aiGlobalDailyLimit: 40, tagger: null, tagGlobalDailyLimit: 400, aiTestCounters: false, stylist: null, weather: createFakeWeatherClient(), outfitGlobalDailyLimit: 60 });
    photo = await sharp({ create: { width: 600, height: 800, channels: 3, background: "#c8a27a" } }).jpeg().toBuffer();
  });
  afterAll(async () => db?.cleanup());

  const headers = (cookie?: string) => ({
    origin: ORIGIN,
    [CLIENT_IP_HEADER]: `10.9.${randomBytes(1)[0]}.${randomBytes(1)[0]}`,
    ...(cookie ? { cookie } : {}),
  });
  const call = (cookie: string, path: string, init: { method?: string; body?: unknown } = {}) =>
    app.request(path, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: { ...headers(cookie), "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  const upload = (cookie: string, bytes: Buffer = photo) => {
    const form = new FormData();
    form.append("photo", new File([new Uint8Array(bytes)], "look.jpg", { type: "image/jpeg" }));
    return app.request("/api/inspiration", { method: "POST", headers: headers(cookie), body: form });
  };

  /** Fast setup: n looks put straight in (same repo function and photo store as the route). */
  const userIdOf = async (cookie: string) => ((await (await call(cookie, "/api/auth/get-session")).json()) as Json).user.id as string;
  async function seedLooks(cookie: string, n: number) {
    const id = await userIdOf(cookie);
    for (let i = 0; i < n; i++) {
      const key = newInspirationKey(id);
      await storage.put(key, photo);
      expect(await addInspirationPhoto(db.app!, id, key, 8)).toBe(true);
    }
  }

  /**
   * A student from before the 3–8 limit: n looks (up to 15 were allowed) with the old default
   * choice, the first 8 (written as the owner, like the old upload did).
   */
  async function seedLegacyLooks(cookie: string, n: number) {
    const id = await userIdOf(cookie);
    const keys: string[] = [];
    for (let i = 0; i < n; i++) {
      const key = newInspirationKey(id);
      await storage.put(key, photo);
      keys.push(key);
    }
    await db.owner.query(
      "update style_profiles set inspiration_paths = $2::text[], inspiration_selected = $3::text[] where user_id = $1",
      [id, keys, keys.slice(0, 8)],
    );
    return keys;
  }

  /** A fresh student who has finished the questionnaire (step: inspiration). */
  async function student(name = "Maya") {
    const email = `${name.toLowerCase()}.${randomBytes(4).toString("hex")}@example.test`;
    const res = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { ...headers(), "content-type": "application/json" },
      body: JSON.stringify({ name, email, password: "correct-horse-1" }),
    });
    const cookie = res.headers.getSetCookie().find((h) => h.startsWith("sola.session_token="))!.split(";")[0];
    expect((await call(cookie, "/api/onboarding/style", { body: answers })).status).toBe(200);
    return cookie;
  }

  it("blocks uploads before the questionnaire is done", async () => {
    const email = `early.${randomBytes(4).toString("hex")}@example.test`;
    const res = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { ...headers(), "content-type": "application/json" },
      body: JSON.stringify({ name: "Early", email, password: "correct-horse-1" }),
    });
    const cookie = res.headers.getSetCookie().find((h) => h.startsWith("sola.session_token="))!.split(";")[0];
    expect((await upload(cookie)).status).toBe(409);
    expect((await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} })).status).toBe(409);
  });

  it("full flow: upload 3 → analyze → reuse without a second call → complete → wardrobe", async () => {
    const cookie = await student();
    expect((await call(cookie, "/api/onboarding/inspiration/complete", { body: {} })).status).toBe(409);

    for (let i = 0; i < 2; i++) expect((await upload(cookie)).status).toBe(201);
    const tooFew = await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });
    expect(tooFew.status).toBe(400);
    expect(((await tooFew.json()) as Json).error).toBe(COPY.tooFew);
    const third = (await (await upload(cookie)).json()) as Json;
    expect(third.key).toMatch(/^inspiration\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/);
    expect(third.url).toBe(`/photos/${third.key}`); // shown through SOLA's own address

    const before = analyzer.calls;
    const first = (await (await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} })).json()) as Json;
    expect(first).toMatchObject({ reused: false, analysesLeft: 1, summary: { aesthetic: "Quiet Luxury & Soft Tailoring" } });
    const again = (await (await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} })).json()) as Json;
    expect(again).toMatchObject({ reused: true, analysesLeft: 1 });
    expect(analyzer.calls).toBe(before + 1); // the second request cost nothing

    const view = (await (await call(cookie, "/api/inspiration")).json()) as Json;
    expect(view.photos).toHaveLength(3);
    expect(view.summary.aesthetic).toBe("Quiet Luxury & Soft Tailoring");
    expect(view.limits).toEqual({ min: 3, max: 8 });

    expect(((await (await call(cookie, "/api/onboarding/inspiration/complete", { body: {} })).json()) as Json).step).toBe("wardrobe");
    expect(((await (await call(cookie, "/api/me")).json()) as Json).profile.onboardingStep).toBe("wardrobe");
  });

  it("changing photos or answers keeps the last analysis but marks it out of date (My Style)", async () => {
    const cookie = await student();
    for (let i = 0; i < 4; i++) await upload(cookie);
    await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });
    const view = async () => (await (await call(cookie, "/api/inspiration")).json()) as Json;
    const { photos, latest } = await view();
    expect(latest).toMatchObject({ upToDate: true, summary: { aesthetic: "Quiet Luxury & Soft Tailoring" } });
    expect(Date.parse(latest.analyzedAt)).toBeGreaterThan(Date.now() - 60_000);

    expect((await call(cookie, "/api/inspiration", { method: "DELETE", body: { key: photos[0].key } })).status).toBe(200);
    let v = await view();
    expect(v.summary).toBeNull(); // onboarding needs a fresh analysis
    expect(v.latest).toMatchObject({ upToDate: false, summary: { aesthetic: "Quiet Luxury & Soft Tailoring" } });
    expect(storage.keys()).not.toContain(photos[0].key);

    await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });
    expect((await view()).latest.upToDate).toBe(true);
    await call(cookie, "/api/style/questionnaire", { method: "PUT", body: { ...answers, palette: ["noir-navy"] } });
    v = await view();
    expect(v.summary).toBeNull();
    expect(v.latest.upToDate).toBe(false);
    expect((await call(cookie, "/api/onboarding/inspiration/complete", { body: {} })).status).toBe(409);
  });

  it("My Style after onboarding: edit answers without repeating onboarding, add/remove photos, reanalyze within the limits", async () => {
    const cookie = await student();
    for (let i = 0; i < 3; i++) await upload(cookie);
    await call(cookie, "/api/onboarding/inspiration/complete", { body: { skipAnalysis: true } }); // skipped analysis
    const token = decodeURIComponent(cookie.split("=")[1]).split(".")[0];
    await db.owner.query(`update profiles set onboarding_step = 'done' where id = (select "userId" from "session" where token = $1)`, [token]);
    const me = (await (await call(cookie, "/api/me")).json()) as Json;
    expect(me.profile.onboardingStep).toBe("done");
    expect(((await (await call(cookie, "/api/inspiration")).json()) as Json).latest).toBeNull(); // empty state

    const edited = { ...answers, silhouette: ["flowing"] };
    expect((await call(cookie, "/api/style/questionnaire", { method: "PUT", body: edited })).status).toBe(200);
    expect(((await (await call(cookie, "/api/style/questionnaire")).json()) as Json).answers).toEqual(edited);
    expect(((await (await call(cookie, "/api/me")).json()) as Json).profile.onboardingStep).toBe("done"); // not reset
    expect((await call(cookie, "/api/onboarding/style", { body: edited })).status).toBe(409); // onboarding route stays closed

    expect((await upload(cookie)).status).toBe(201);
    const before = analyzer.calls;
    const res = (await (await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} })).json()) as Json;
    expect(res).toMatchObject({ reused: false, analysesLeft: 1 });
    expect(analyzer.calls).toBe(before + 1);
    const v = (await (await call(cookie, "/api/inspiration")).json()) as Json;
    expect(v.photos).toHaveLength(4);
    expect(v.latest.upToDate).toBe(true);
  });

  it("the overall AI budget used up: an honest message, and today's analysis is given back", async () => {
    const cookie = await student();
    for (let i = 0; i < 3; i++) await upload(cookie);
    analyzer.set("budget");
    const res = await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });
    expect(res.status).toBe(503);
    expect((await res.json()) as Json).toMatchObject({ error: COPY.budget, analysesLeft: 2 });
    analyzer.set("summary");
  });

  it("3–8 looks and every one is analyzed; a 9th is refused, also when uploads arrive at the same time", { timeout: 120_000 }, async () => {
    const cookie = await student();
    expect((await upload(cookie, Buffer.from("not an image"))).status).toBe(400);
    await seedLooks(cookie, 5);
    let view = (await (await call(cookie, "/api/inspiration")).json()) as Json;
    expect(view.limits).toEqual({ min: 3, max: 8 });
    expect(view.mustChoose).toBe(false);
    expect(view.analyzed).toEqual(view.photos.map((p: Json) => p.key)); // all of them, no choosing
    const sixth = (await (await upload(cookie)).json()) as Json;
    expect(sixth).not.toHaveProperty("selected");
    view = (await (await call(cookie, "/api/inspiration")).json()) as Json;
    expect(view.analyzed).toContain(sixth.key);

    analyzer.set("summary");
    await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });
    expect(analyzer.lastImages).toBe(6); // every look is sent

    // There's nothing to choose with 8 or fewer.
    const choose = await call(cookie, "/api/inspiration/selection", { method: "PUT", body: { keys: [sixth.key] } });
    expect(choose.status).toBe(409);
    expect(((await choose.json()) as Json).error).toBe(COPY.noChoice);

    // Up to 8, also when uploads arrive at the same time.
    await seedLooks(cookie, 1);
    const results = await Promise.all(Array.from({ length: 3 }, () => upload(cookie)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    const full = results.filter((r) => r.status === 409);
    expect(full).toHaveLength(2);
    expect(((await full[0].json()) as Json).error).toBe(COPY.full);
    view = (await (await call(cookie, "/api/inspiration")).json()) as Json;
    expect(view.photos).toHaveLength(8);
    expect(view.analyzed).toHaveLength(8);
    analyzer.set("summary");
    await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });
    expect(analyzer.lastImages).toBe(8);
  });

  it("a student with more than 8 looks from before keeps them all and chooses which 8 are analyzed", { timeout: 120_000 }, async () => {
    const cookie = await student();
    const keys = await seedLegacyLooks(cookie, 12);
    let view = (await (await call(cookie, "/api/inspiration")).json()) as Json;
    expect(view.photos).toHaveLength(12); // nothing deleted
    expect(view.mustChoose).toBe(true);
    expect(view.analyzed).toEqual(keys.slice(0, 8)); // her earlier choice is kept
    expect(storage.keys().filter((k) => keys.includes(k))).toHaveLength(12);

    // No new looks until she is back to 8 or fewer.
    const add = await upload(cookie);
    expect(add.status).toBe(409);
    expect(((await add.json()) as Json).error).toBe(COPY.full);

    const choose = (k: unknown) => call(cookie, "/api/inspiration/selection", { method: "PUT", body: { keys: k } });
    const two = (await (await choose(keys.slice(4, 6))).json()) as Json;
    expect(two).toEqual({ analyzed: keys.slice(4, 6), mustChoose: true, upToDate: false });
    const tooFew = await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });
    expect(tooFew.status).toBe(400);
    expect(((await tooFew.json()) as Json).error).toBe(COPY.chooseMore);

    // Any order is stored in gallery order, and only 8 are ever sent.
    const eight = keys.slice(4, 12);
    expect(((await (await choose([...eight].reverse())).json()) as Json).analyzed).toEqual(eight);
    analyzer.set("summary");
    expect((await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} })).status).toBe(200);
    expect(analyzer.lastImages).toBe(8);

    // Invalid choices change nothing.
    const other = await student("Noa");
    await seedLooks(other, 1);
    const noaKey = ((await (await call(other, "/api/inspiration")).json()) as Json).photos[0].key;
    for (const bad of [keys.slice(0, 9), [keys[0], keys[0]], [noaKey], ["inspiration/x/y.jpg"], "nope"]) {
      const res = await choose(bad);
      expect(res.status).toBe(400);
      expect(((await res.json()) as Json).error).toBe(COPY.badSelection);
    }
    expect(((await (await call(cookie, "/api/inspiration")).json()) as Json).analyzed).toEqual(eight);

    // Deleting down to 8: all of her remaining looks are analyzed and the choice disappears.
    for (const key of keys.slice(0, 3)) await call(cookie, "/api/inspiration", { method: "DELETE", body: { key } });
    const last = (await (await call(cookie, "/api/inspiration", { method: "DELETE", body: { key: keys[3] } })).json()) as Json;
    expect(last).toMatchObject({ ok: true, mustChoose: false, analyzed: keys.slice(4) });
    view = (await (await call(cookie, "/api/inspiration")).json()) as Json;
    expect(view.photos.map((p: Json) => p.key)).toEqual(keys.slice(4));
    expect(view.mustChoose).toBe(false);
    expect(view.latest.upToDate).toBe(true); // the 8 she analyzed are exactly what's left
  });

  it("upload and delete say whether the analysis is still up to date (My Style shows it without a reload)", { timeout: 120_000 }, async () => {
    const cookie = await student();
    await seedLooks(cookie, 3);
    analyzer.set("summary");
    await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });
    const keys = ((await (await call(cookie, "/api/inspiration")).json()) as Json).photos.map((p: Json) => p.key);
    const added = (await (await upload(cookie)).json()) as Json;
    expect(added).toMatchObject({ upToDate: false }); // a new look is analyzed, so a new analysis is needed
    const deleted = (await (await call(cookie, "/api/inspiration", { method: "DELETE", body: { key: added.key } })).json()) as Json;
    expect(deleted).toEqual({ ok: true, upToDate: true, analyzed: keys, mustChoose: false }); // back to the analyzed looks
  });

  it("2 analyses per student per day; refused or unusable (billed) answers count, only unbilled failures are refunded", async () => {
    const cookie = await student();
    for (let i = 0; i < 3; i++) await upload(cookie);
    const analyze = () => call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });

    analyzer.set("fail");
    const failed = await analyze();
    expect(failed.status).toBe(503);
    expect(((await failed.json()) as Json).analysesLeft).toBe(2); // refunded

    analyzer.set("refused");
    const refused = await analyze();
    expect(refused.status).toBe(422);
    expect(((await refused.json()) as Json).analysesLeft).toBe(1);

    // A billed answer SOLA can't use (e.g. cut off) is not refunded, so it can't be repeated for free.
    analyzer.set("unusable");
    const unusable = await analyze();
    expect(unusable.status).toBe(502);
    expect(((await unusable.json()) as Json).analysesLeft).toBe(0);
    const calls = analyzer.calls;
    const limited = await analyze();
    expect(limited.status).toBe(429);
    expect(((await limited.json()) as Json).error).toBe(COPY.userLimit);
    expect(analyzer.calls).toBe(calls); // no call once over the limit
    analyzer.set("summary");
  });

  it("a real answer after a refusal uses the second slot, then the limit applies", async () => {
    const cookie = await student();
    for (let i = 0; i < 3; i++) await upload(cookie);
    const analyze = () => call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });
    analyzer.set("refused");
    expect((await analyze()).status).toBe(422);
    analyzer.set("summary");
    expect((await analyze()).status).toBe(200);
    // New photo → new input, but today's two analyses are used up.
    await upload(cookie);
    const calls = analyzer.calls;
    const limited = await analyze();
    expect(limited.status).toBe(429);
    expect(((await limited.json()) as Json).error).toBe(COPY.userLimit);
    expect(analyzer.calls).toBe(calls); // no call once over the limit
  });

  it("analysis is switched off (503) without an API key, and costs nothing", async () => {
    const off = createApp({ auth, db: db.app!, trustedOrigin: ORIGIN, storage, analyzer: null, aiGlobalDailyLimit: 40, tagger: null, tagGlobalDailyLimit: 400, aiTestCounters: false, stylist: null, weather: createFakeWeatherClient(), outfitGlobalDailyLimit: 60 });
    const cookie = await student();
    for (let i = 0; i < 3; i++) await upload(cookie);
    const res = await off.request("/api/onboarding/inspiration/analyze", {
      method: "POST",
      headers: { ...headers(cookie), "content-type": "application/json" },
      body: "{}",
    });
    expect(res.status).toBe(503);
    expect(((await res.json()) as Json).error).toBe(COPY.off);
    const me = (await (await call(cookie, "/api/auth/get-session")).json()) as Json;
    expect(await aiCallsToday(db.app!, me.user.id)).toBe(0);
  });

  describe("safeguards under concurrency", () => {
    it("the per-student limit holds when 5 requests race", async () => {
      const u = await insertUser(db.app!, "Race");
      const results = await Promise.all(Array.from({ length: 5 }, () => reserveAiCall(db.app!, u, { user: 2, global: 1000 })));
      expect(results.filter((r) => r.ok)).toHaveLength(2);
      expect(await aiCallsToday(db.app!, u)).toBe(2);
    });

    it("the global limit holds across students, and a refused user slot leaves global untouched", async () => {
      const users = await Promise.all(Array.from({ length: 6 }, (_, i) => insertUser(db.app!, `G${i}`)));
      const { rows } = await db.owner.query<{ count: number }>(
        "select coalesce(max(count), 0) as count from ai_usage_daily where scope = 'global' and day = (now() at time zone 'utc')::date",
      );
      const limit = rows[0].count + 3;
      const results = await Promise.all(users.map((u) => reserveAiCall(db.app!, u, { user: 2, global: limit })));
      expect(results.filter((r) => r.ok)).toHaveLength(3);
      expect(results.filter((r) => !r.ok && r.limit === "global")).toHaveLength(3);
      // Students blocked by the global limit kept their own allowance (rolled back).
      const blocked = users.filter((_, i) => !results[i].ok);
      for (const u of blocked) expect(await aiCallsToday(db.app!, u)).toBe(0);
    });

    it("a limit of 0 allows nothing, even the first call of the day", async () => {
      const u = await insertUser(db.app!, "Zero");
      expect(await reserveAiCall(db.app!, u, { user: 2, global: 0 })).toEqual({ ok: false, limit: "global" });
      expect(await reserveAiCall(db.app!, u, { user: 0, global: 1000 })).toEqual({ ok: false, limit: "user" });
      expect(await aiCallsToday(db.app!, u)).toBe(0);
    });

    it("refunds give the slot back once", async () => {
      const u = await insertUser(db.app!, "Refund");
      const r = await reserveAiCall(db.app!, u, { user: 2, global: 1000 });
      expect(r.ok).toBe(true);
      if (r.ok) await refundAiCall(db.app!, u, r.day);
      expect(await aiCallsToday(db.app!, u)).toBe(0);
    });

    it("only one analysis at a time per student; a stale lock can be taken over", async () => {
      const u = await insertUser(db.app!, "Lock");
      const tokens = await Promise.all(Array.from({ length: 4 }, () => acquireAnalysisLock(db.app!, u)));
      expect(tokens.filter(Boolean)).toHaveLength(1);
      const token = tokens.find(Boolean)!;

      await db.owner.query("update ai_analysis_locks set started_at = now() - interval '10 minutes' where user_id = $1", [u]);
      const takeover = await acquireAnalysisLock(db.app!, u);
      expect(takeover).not.toBeNull();
      await releaseAnalysisLock(db.app!, u, token); // the old request must not release the new lock
      expect(await acquireAnalysisLock(db.app!, u)).toBeNull();
      await releaseAnalysisLock(db.app!, u, takeover!);
      expect(await acquireAnalysisLock(db.app!, u)).not.toBeNull();
    });

    it("a running analysis makes a second request wait its turn (409)", async () => {
      const cookie = await student();
      for (let i = 0; i < 3; i++) await upload(cookie);
      const me = (await (await call(cookie, "/api/auth/get-session")).json()) as Json;
      const token = await acquireAnalysisLock(db.app!, me.user.id);
      const res = await call(cookie, "/api/onboarding/inspiration/analyze", { body: {} });
      expect(res.status).toBe(409);
      expect(((await res.json()) as Json).error).toBe(COPY.running);
      await releaseAnalysisLock(db.app!, me.user.id, token!);
    });
  });

  describe("cross-account isolation", () => {
    it("a student can't see, remove or analyze another student's photos", async () => {
      const maya = await student("Maya");
      const noa = await student("Noa");
      const mayaKey = ((await (await upload(maya)).json()) as Json).key as string;

      expect(((await (await call(noa, "/api/inspiration")).json()) as Json).photos).toEqual([]);
      expect((await call(noa, "/api/inspiration", { method: "DELETE", body: { key: mayaKey } })).status).toBe(404);
      expect(storage.keys()).toContain(mayaKey);
      expect(((await (await call(maya, "/api/inspiration")).json()) as Json).photos).toHaveLength(1);
    });

    it("repo functions only touch the given user's row", async () => {
      const a = await insertUser(db.app!, "A");
      const b = await insertUser(db.app!, "B");
      await ensureProfile(db.app!, a, "A");
      await ensureProfile(db.app!, b, "B");
      const keyA = newInspirationKey(a);
      expect(await addInspirationPhoto(db.app!, a, keyA, 8)).toBe(true);
      expect(await setAnalysisSelection(db.app!, b, [keyA], 8)).toBe(false); // not B's look
      expect((await getStyleState(db.app!, a))?.analyzed).toEqual([keyA]);
      expect(await removeInspirationPhoto(db.app!, b, keyA)).toBe(false);
      const summary = (await createFakeStyleAnalyzer().analyze({ images: [], answers: {} })) as Extract<StyleResult, { kind: "summary" }>;
      await saveStyleSummary(db.app!, a, summary.summary, "hash-a");
      expect((await getStyleState(db.app!, b))?.summary).toBeNull();
      expect((await getStyleState(db.app!, b))?.photos).toEqual([]);
      expect((await getStyleState(db.app!, a))?.photos).toEqual([keyA]);
      expect(await addInspirationPhoto(db.app!, "00000000-0000-0000-0000-000000000000", keyA, 8)).toBe(false);
    });

    it("the app role can't change the schema of the new tables", async () => {
      await expect(db.app!.query("drop table ai_usage_daily")).rejects.toThrow();
      await expect(db.app!.query("alter table ai_analysis_locks add column x int")).rejects.toThrow();
    });
  });
});
