import { createFakeWeatherClient } from "../weather/weather.js";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFakeClothingTagger, TaggingUnavailable, type ClothingTagger } from "../ai/clothing-tagger.js";
import { AiBudgetExhausted } from "../ai/spend-guard.js";
import { createFakeStyleAnalyzer } from "../ai/style-analyzer.js";
import { createApp } from "../app.js";
import { CLIENT_IP_HEADER, createAuth } from "../auth.js";
import { aiCallsToday } from "../db/repos/ai-usage.js";
import { addItem, deleteItem, DuplicatePhoto, hasPhoto, listItems, updateItem } from "../db/repos/wardrobe.js";
import { DUPLICATE_PHOTO, photoSha256 } from "../domain/photo-hash.js";
import { ensureProfile } from "../db/repos/profiles.js";
import { createMemoryStorage, newPhotoKey, type PhotoStorage } from "../storage/photos.js";
import { createTestDb, insertUser, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { WARDROBE_COPY } from "./wardrobe.js";

const ORIGIN = "http://localhost:3000";
const answers = { aesthetic: ["quiet-luxury"], palette: ["warm-neutrals"], silhouette: ["tailored"], occasions: ["lectures"] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose JSON for assertions
type Json = any;

describe.skipIf(!TEST_DATABASE_URL)("wardrobe + review (real Postgres, restricted role)", () => {
  let db: TestDb;
  let auth: ReturnType<typeof createAuth>;
  const storage = createMemoryStorage();
  let photo: Buffer;

  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
    auth = createAuth({ db: db.app!, secret: randomBytes(32).toString("hex"), baseURL: ORIGIN });
    photo = await sharp({ create: { width: 600, height: 800, channels: 3, background: "#f3ede2" } }).jpeg().toBuffer();
  });
  afterAll(async () => db?.cleanup());

  /** An app with the given tagger (or none) and counters. */
  const appWith = (tagger: ClothingTagger | null, opts: { tagGlobalDailyLimit?: number; aiTestCounters?: boolean; storage?: PhotoStorage } = {}) =>
    createApp({
      auth,
      db: db.app!,
      trustedOrigin: ORIGIN,
      storage: opts.storage ?? storage,
      analyzer: createFakeStyleAnalyzer(),
      aiGlobalDailyLimit: 40,
      tagger,
      tagGlobalDailyLimit: opts.tagGlobalDailyLimit ?? 400,
      aiTestCounters: opts.aiTestCounters ?? false,
      stylist: null,
      weather: createFakeWeatherClient(),
      outfitGlobalDailyLimit: 60,
    });
  const app = () => appWith(createFakeClothingTagger());

  const headers = (cookie?: string) => ({
    origin: ORIGIN,
    [CLIENT_IP_HEADER]: `10.7.${randomBytes(1)[0]}.${randomBytes(1)[0]}`,
    ...(cookie ? { cookie } : {}),
  });
  const call = (a: ReturnType<typeof createApp>, cookie: string, path: string, init: { method?: string; body?: unknown } = {}) =>
    a.request(path, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: { ...headers(cookie), "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  const SHADES = ["#f3ede2", "#36393b", "#1f1e1d", "#e9dcc3", "#c8a27a", "#6b4a33"];
  // Each default upload is a different photo (same cream color, a slightly different width), so
  // a student can upload several without hitting the duplicate-photo check.
  let fresh = 0;
  const creamPhoto = () => sharp({ create: { width: 600 + (fresh++ % 300), height: 800, channels: 3, background: "#f3ede2" } }).jpeg().toBuffer();
  /** Uploads one photo; the fake tagger types it by color (cream top, charcoal bottom, black shoes, ...). */
  const upload = async (a: ReturnType<typeof createApp>, cookie: string, shade?: string) =>
    uploadBytes(a, cookie, shade ? await sharp({ create: { width: 600, height: 800, channels: 3, background: shade } }).jpeg().toBuffer() : await creamPhoto());
  /** Uploads exactly these bytes. */
  const uploadBytes = async (a: ReturnType<typeof createApp>, cookie: string, bytes: Buffer) => {
    const form = new FormData();
    form.append("photo", new File([new Uint8Array(bytes)], "piece.jpg", { type: "image/jpeg" }));
    return a.request("/api/wardrobe", { method: "POST", headers: headers(cookie), body: form });
  };

  /** A student who has done steps 1–2 (inspiration skipped) and is on the wardrobe step. */
  async function student(a: ReturnType<typeof createApp>, name = "Maya", toWardrobe = true) {
    const email = `${name.toLowerCase()}.${randomBytes(4).toString("hex")}@example.test`;
    const res = await a.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { ...headers(), "content-type": "application/json" },
      body: JSON.stringify({ name, email, password: "correct-horse-1" }),
    });
    const cookie = res.headers.getSetCookie().find((h) => h.startsWith("sola.session_token="))!.split(";")[0];
    expect((await call(a, cookie, "/api/onboarding/style", { body: answers })).status).toBe(200);
    if (toWardrobe) {
      const skip = await call(a, cookie, "/api/onboarding/inspiration/complete", { body: { skipAnalysis: true } });
      expect(((await skip.json()) as Json).step).toBe("wardrobe");
    }
    const me = (await (await call(a, cookie, "/api/auth/get-session")).json()) as Json;
    return { cookie, id: me.user.id as string };
  }

  it("inspiration can be skipped for now, but not completed without a summary otherwise", async () => {
    const a = app();
    const { cookie } = await student(a, "Skip", false);
    expect((await call(a, cookie, "/api/onboarding/inspiration/complete", { body: {} })).status).toBe(409);
    expect(((await (await call(a, cookie, "/api/onboarding/inspiration/complete", { body: { skipAnalysis: true } })).json()) as Json).step).toBe("wardrobe");
  });

  it("blocks wardrobe uploads before the wardrobe step", async () => {
    const a = app();
    const { cookie } = await student(a, "Early", false);
    expect((await upload(a, cookie)).status).toBe(409);
  });

  it("full flow with AI tags: 5 pieces → review → done (+ events)", async () => {
    const a = app();
    const { cookie, id } = await student(a);
    expect((await call(a, cookie, "/api/onboarding/wardrobe/complete", { body: {} })).status).toBe(409);
    for (let i = 0; i < 5; i++) {
      const res = await upload(a, cookie, SHADES[i]);
      expect(res.status).toBe(201);
      expect(((await res.json()) as Json).tagging).toBe("tagged");
    }
    const view = (await (await call(a, cookie, "/api/wardrobe")).json()) as Json;
    expect(view.items.map((i: Json) => i.category)).toEqual(["top", "bottom", "shoes", "dress", "trench_coat"]);
    expect(view.items[0]).toMatchObject({ name: "Cream knit sweater", colors: ["cream"], aiTagged: true });
    expect(view.items[0].url).toMatch(/^\/photos\/wardrobe\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/);
    expect(view.missingForOutfits).toEqual([]);
    expect(view.limits).toEqual({ min: 5, goal: 10, max: 100 });

    expect(((await (await call(a, cookie, "/api/onboarding/wardrobe/complete", { body: {} })).json()) as Json).step).toBe("review");
    expect(((await (await call(a, cookie, "/api/onboarding/review/complete", { body: {} })).json()) as Json).step).toBe("done");
    const { rows } = await db.owner.query<{ name: string; n: number }>(
      "select name, count(*)::int as n from events where user_id = $1 group by name order by name",
      [id],
    );
    expect(rows).toEqual([
      { name: "item_uploaded", n: 5 },
      { name: "onboarding_completed", n: 1 },
    ]);
    // Adding pieces keeps working after onboarding ("at any time").
    expect((await upload(a, cookie)).status).toBe(201);
  });

  it("without AI the student picks types; untyped pieces don't count", async () => {
    const off = appWith(null);
    const { cookie } = await student(off, "Manual");
    for (let i = 0; i < 5; i++) {
      const res = (await (await upload(off, cookie)).json()) as Json;
      expect(res.tagging).toBe("off");
      expect(res.item).toMatchObject({ category: null, colors: [], name: "", aiTagged: false });
    }
    const view = (await (await call(off, cookie, "/api/wardrobe")).json()) as Json;
    expect(view.taggingAvailable).toBe(false);
    expect((await call(off, cookie, "/api/onboarding/wardrobe/complete", { body: {} })).status).toBe(409);

    const types = ["top", "bottom", "shoes", "bag", "accessory"];
    for (const [i, item] of view.items.entries()) {
      const res = await call(off, cookie, `/api/wardrobe/${item.id}`, { method: "PATCH", body: { category: types[i], colors: ["black"], name: `Piece ${i}` } });
      expect(res.status).toBe(200);
    }
    expect(((await (await call(off, cookie, "/api/onboarding/wardrobe/complete", { body: {} })).json()) as Json).step).toBe("review");
  });

  it("validates edits, and marks AI-tagged pieces the student corrected", async () => {
    const a = app();
    const { cookie, id } = await student(a, "Edit");
    const item = ((await (await upload(a, cookie)).json()) as Json).item;
    for (const bad of [{}, { category: "hat" }, { colors: [] }, { colors: ["black", "black"] }, { colors: ["a", "b"] }, { name: "x".repeat(61) }, { extra: 1 }]) {
      expect((await call(a, cookie, `/api/wardrobe/${item.id}`, { method: "PATCH", body: bad })).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await call(a, cookie, "/api/wardrobe/not-a-uuid", { method: "PATCH", body: { name: "x" } })).status).toBe(404);
    const res = (await (await call(a, cookie, `/api/wardrobe/${item.id}`, { method: "PATCH", body: { category: "outerwear" } })).json()) as Json;
    expect(res.item).toMatchObject({ category: "outerwear", name: "Cream knit sweater", colors: ["cream"] });
    const { rows } = await db.owner.query("select user_corrected from clothing_items where user_id = $1", [id]);
    expect(rows).toEqual([{ user_corrected: true }]);
  });

  it("accepts the scarf type: saved, listed and allowed by the database; existing types unchanged", async () => {
    const a = app();
    const { cookie, id } = await student(a, "Scarf");
    const item = ((await (await upload(a, cookie)).json()) as Json).item;
    const res = await call(a, cookie, `/api/wardrobe/${item.id}`, { method: "PATCH", body: { category: "scarf", name: "Cream wool scarf" } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Json).item).toMatchObject({ category: "scarf", name: "Cream wool scarf" });
    const view = (await (await call(a, cookie, "/api/wardrobe")).json()) as Json;
    expect(view.items.map((i: Json) => i.category)).toEqual(["scarf"]);
    expect((await call(a, cookie, `/api/wardrobe/${item.id}`, { method: "PATCH", body: { category: "scarves" } })).status).toBe(400);

    // The database itself allows scarf and still allows every earlier type, but nothing made up.
    const { rows } = await db.owner.query("select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'clothing_items'::regclass and conname = 'clothing_items_category_check'");
    for (const t of ["top", "bottom", "dress", "outerwear", "trench_coat", "blazer", "jacket", "shoes", "bag", "accessory", "scarf"]) expect(rows[0].def).toContain(`'${t}'`);
    await expect(
      db.owner.query("update clothing_items set category = 'scarves' where user_id = $1", [id]),
    ).rejects.toThrow(/clothing_items_category_check/);
  });

  it("accepts the trench_coat, blazer and jacket types; outerwear stays outerwear; made-up types are refused", async () => {
    const a = app();
    const { cookie, id } = await student(a, "Layers");
    const coat = ((await (await upload(a, cookie, SHADES[4])).json()) as Json).item; // fake tagger: camel trench coat
    expect(coat).toMatchObject({ category: "trench_coat", name: "Camel trench coat" });
    const piece = ((await (await upload(a, cookie)).json()) as Json).item;
    for (const type of ["outerwear", "trench_coat", "blazer", "jacket"]) {
      const res = await call(a, cookie, `/api/wardrobe/${piece.id}`, { method: "PATCH", body: { category: type } });
      expect(res.status, type).toBe(200);
      expect(((await res.json()) as Json).item.category).toBe(type);
    }
    const view = (await (await call(a, cookie, "/api/wardrobe")).json()) as Json;
    expect(view.items.map((i: Json) => i.category).sort()).toEqual(["jacket", "trench_coat"]);
    for (const bad of ["trench-coat", "trench coat", "Trench Coat", "trenchcoat", "Blazer", "blazers", "Jacket", "jackets", "coat"]) {
      expect((await call(a, cookie, `/api/wardrobe/${piece.id}`, { method: "PATCH", body: { category: bad } })).status, bad).toBe(400);
    }
    for (const bad of ["trench", "coat", "blazers"]) {
      await expect(db.owner.query("update clothing_items set category = $2 where user_id = $1", [id, bad]), bad).rejects.toThrow(/clothing_items_category_check/);
    }
  });

  it("deleting a piece removes the photo too", async () => {
    const a = app();
    const { cookie } = await student(a, "Del");
    const item = ((await (await upload(a, cookie)).json()) as Json).item;
    const before = storage.keys().length;
    expect((await call(a, cookie, `/api/wardrobe/${item.id}`, { method: "DELETE" })).status).toBe(200);
    expect(storage.keys().length).toBe(before - 1);
    expect(((await (await call(a, cookie, "/api/wardrobe")).json()) as Json).items).toEqual([]);
    expect((await call(a, cookie, `/api/wardrobe/${item.id}`, { method: "DELETE" })).status).toBe(404);
  });

  describe("AI tagging safeguards", () => {
    it("over the global tag limit, pieces are still saved untagged (no call)", async () => {
      const tagger = createFakeClothingTagger();
      const limited = appWith(tagger, { tagGlobalDailyLimit: 0 });
      const { cookie } = await student(limited, "Limit");
      const res = (await (await upload(limited, cookie)).json()) as Json;
      expect(res).toMatchObject({ tagging: "limit", item: { category: null } });
      expect(tagger.calls).toBe(0);
    });

    it.each(["app-cap", "provider-limit"] as const)(
      "refused for money reasons (%s): tagging is \"paused\" (not a technical failure), refunded, and the piece is saved untagged",
      async (reason) => {
        const broke: ClothingTagger = { tag: async () => Promise.reject(new AiBudgetExhausted(reason)) };
        const a = appWith(broke);
        const { cookie, id } = await student(a, "Paused");
        const res = (await (await upload(a, cookie)).json()) as Json;
        expect(res).toMatchObject({ tagging: "paused", item: { category: null, colors: [] } });
        expect(await aiCallsToday(db.app!, id, { feature: "tagging", test: false })).toBe(0); // her daily allowance is untouched
        // Manual fallback still works: she types it herself.
        const typed = await call(a, cookie, `/api/wardrobe/${res.item.id}`, { method: "PATCH", body: { category: "top", colors: ["cream"], name: "Cream knit" } });
        expect(typed.status).toBe(200);
      },
    );

    it("a failed call (nothing billed) is refunded; the piece is saved untagged", async () => {
      const failing: ClothingTagger = { tag: async () => Promise.reject(new TaggingUnavailable("outage")) };
      const a = appWith(failing);
      const { cookie, id } = await student(a, "Fail");
      expect(((await (await upload(a, cookie)).json()) as Json).tagging).toBe("unavailable");
      expect(await aiCallsToday(db.app!, id, { feature: "tagging", test: false })).toBe(0);
    });

    it("an unrecognized photo (billed) uses the slot", async () => {
      const a = appWith({ tag: async () => ({ kind: "unrecognized" }) });
      const { cookie, id } = await student(a, "Unrec");
      expect(((await (await upload(a, cookie)).json()) as Json).tagging).toBe("unrecognized");
      expect(await aiCallsToday(db.app!, id, { feature: "tagging", test: false })).toBe(1);
    });

    it("fake-AI runs count apart from live students (test: counters)", async () => {
      const a = appWith(createFakeClothingTagger(), { aiTestCounters: true });
      const { cookie, id } = await student(a, "Test");
      await upload(a, cookie);
      expect(await aiCallsToday(db.app!, id, { feature: "tagging", test: true })).toBe(1);
      expect(await aiCallsToday(db.app!, id, { feature: "tagging", test: false })).toBe(0);
      const { rows } = await db.owner.query<{ scope: string }>("select scope from ai_usage_daily where scope like 'test:%' order by scope");
      expect(rows.map((r) => r.scope)).toEqual(["test:tag:global", `test:tag:user:${id}`]);
    });
  });

  describe("cross-account isolation", () => {
    it("a student can't see, edit or delete another student's pieces", async () => {
      const a = app();
      const maya = await student(a, "Maya");
      const noa = await student(a, "Noa");
      const item = ((await (await upload(a, maya.cookie)).json()) as Json).item;
      expect(((await (await call(a, noa.cookie, "/api/wardrobe")).json()) as Json).items).toEqual([]);
      expect((await call(a, noa.cookie, `/api/wardrobe/${item.id}`, { method: "PATCH", body: { name: "mine now" } })).status).toBe(404);
      expect((await call(a, noa.cookie, `/api/wardrobe/${item.id}`, { method: "DELETE" })).status).toBe(404);
      expect(((await (await call(a, maya.cookie, "/api/wardrobe")).json()) as Json).items[0].name).toBe(item.name);
    });

    it("repo functions only touch the given user's rows", async () => {
      const a = await insertUser(db.app!, "A");
      const b = await insertUser(db.app!, "B");
      await ensureProfile(db.app!, a, "A");
      const item = await addItem(db.app!, a, { imagePath: newPhotoKey("wardrobe", a), category: "top", colors: ["black"], name: "Tee", aiTagged: false }, 100);
      expect(await listItems(db.app!, b)).toEqual([]);
      expect(await updateItem(db.app!, b, item!.id, { name: "x" })).toBeNull();
      expect(await deleteItem(db.app!, b, item!.id)).toBeNull();
      expect((await listItems(db.app!, a)).map((i) => i.name)).toEqual(["Tee"]);
    });
  });

  describe("duplicate photos", () => {
    const keysOf = (userId: string) => storage.keys().filter((k) => k.startsWith(`wardrobe/${userId}/`));

    it("the same photo twice is refused before tagging or storage; her first piece stays", async () => {
      const tagger = createFakeClothingTagger();
      const a = appWith(tagger);
      const { cookie, id } = await student(a, "Twice");
      expect((await uploadBytes(a, cookie, photo)).status).toBe(201);
      const again = await uploadBytes(a, cookie, photo);
      expect(again.status).toBe(409);
      expect(await again.json()).toEqual({ error: WARDROBE_COPY.duplicate, code: DUPLICATE_PHOTO });
      expect(tagger.calls).toBe(1); // no AI call for the duplicate
      expect(keysOf(id)).toHaveLength(1); // and no second file
      const view = (await (await call(a, cookie, "/api/wardrobe")).json()) as Json;
      expect(view.items).toHaveLength(1);
      // A different photo is still welcome.
      expect((await upload(a, cookie, SHADES[1])).status).toBe(201);
    });

    it("another student can add the same photo", async () => {
      const a = app();
      const maya = await student(a, "Maya");
      const noa = await student(a, "Noa");
      expect((await uploadBytes(a, maya.cookie, photo)).status).toBe(201);
      expect((await uploadBytes(a, noa.cookie, photo)).status).toBe(201);
      expect((await uploadBytes(a, noa.cookie, photo)).status).toBe(409); // but not twice
    });

    it("after deleting the piece (on any device), the same photo can be added again", async () => {
      const a = app();
      const { cookie } = await student(a, "Again");
      const first = ((await (await uploadBytes(a, cookie, photo)).json()) as Json).item;
      expect((await call(a, cookie, `/api/wardrobe/${first.id}`, { method: "DELETE" })).status).toBe(200);
      expect((await uploadBytes(a, cookie, photo)).status).toBe(201);
    });

    /** A counting fake tagger whose calls wait until `release()` (so an upload stays in flight). */
    const heldTagger = () => {
      const fake = createFakeClothingTagger();
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const tagger: ClothingTagger & { calls: number } = {
        calls: 0,
        async tag(jpeg) {
          tagger.calls++;
          await gate;
          return fake.tag(jpeg);
        },
      };
      return { tagger, release };
    };
    const until = async (check: () => boolean) => {
      for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 10));
      expect(check()).toBe(true);
    };

    it("the same photo sent twice at the same moment: [201, 409], one AI call, one row, one file", async () => {
      const { tagger, release } = heldTagger();
      const a = appWith(tagger);
      const { cookie, id } = await student(a, "Race");
      const first = uploadBytes(a, cookie, photo);
      await until(() => tagger.calls === 1); // the first is being tagged, not saved yet
      const second = await uploadBytes(a, cookie, photo); // refused at once by the in-progress guard
      expect(second.status).toBe(409);
      expect(await second.json()).toEqual({ error: WARDROBE_COPY.duplicate, code: DUPLICATE_PHOTO });
      release();
      expect((await first).status).toBe(201);
      expect([(await first).status, second.status]).toEqual([201, 409]);
      expect(tagger.calls).toBe(1);
      expect(await listItems(db.app!, id)).toHaveLength(1);
      expect(keysOf(id)).toHaveLength(1);
    });

    it("another student uploading the same photo at the same moment isn't blocked (both 201)", async () => {
      const { tagger, release } = heldTagger();
      const a = appWith(tagger);
      const maya = await student(a, "Maya");
      const noa = await student(a, "Noa");
      const mine = uploadBytes(a, maya.cookie, photo);
      await until(() => tagger.calls === 1);
      const hers = uploadBytes(a, noa.cookie, photo);
      await until(() => tagger.calls === 2); // her upload got past the guard while Maya's is in flight
      release();
      expect([(await mine).status, (await hers).status]).toEqual([201, 201]);
      expect(await listItems(db.app!, maya.id)).toHaveLength(1);
      expect(await listItems(db.app!, noa.id)).toHaveLength(1);
    });

    it("a failed upload (storage down) leaves no row or file and doesn't block a retry of the same photo", async () => {
      let failNext = true;
      const flaky: PhotoStorage = {
        ...storage,
        async put(key, jpeg) {
          if (failNext) {
            failNext = false;
            throw new Error("bucket unavailable");
          }
          return storage.put(key, jpeg);
        },
      };
      const a = appWith(createFakeClothingTagger(), { storage: flaky });
      const { cookie, id } = await student(a, "Flaky");
      const failed = await uploadBytes(a, cookie, photo);
      expect(failed.status).toBeGreaterThanOrEqual(500);
      expect(await listItems(db.app!, id)).toHaveLength(0);
      expect(keysOf(id)).toHaveLength(0);
      expect((await uploadBytes(a, cookie, photo)).status).toBe(201); // the guard was released
      expect(await listItems(db.app!, id)).toHaveLength(1);
    });

    it("a tagger that throws still saves the piece untagged, and releases the guard", async () => {
      const broken: ClothingTagger = { tag: async () => Promise.reject(new Error("model crashed")) };
      const a = appWith(broken);
      const { cookie } = await student(a, "Broken");
      expect((await uploadBytes(a, cookie, photo)).status).toBe(201);
      expect((await uploadBytes(a, cookie, photo)).status).toBe(409); // now a real duplicate, not a stuck guard
    });

    it("a duplicate caught only by the unique index gives back its tag slot", async () => {
      // As if another server process saved the same photo while this upload was being tagged.
      const fake = createFakeClothingTagger();
      let studentId = "";
      const racing: ClothingTagger = {
        async tag(jpeg) {
          await addItem(db.app!, studentId, { imagePath: newPhotoKey("wardrobe", studentId), category: "top", colors: ["cream"], name: "Tee", aiTagged: false, photoSha256: photoSha256(photo) }, 100);
          return fake.tag(jpeg);
        },
      };
      const a = appWith(racing);
      const { cookie, id } = await student(a, "Index");
      studentId = id;
      const res = await uploadBytes(a, cookie, photo);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: WARDROBE_COPY.duplicate, code: DUPLICATE_PHOTO });
      expect(await aiCallsToday(db.app!, id, { feature: "tagging", test: false })).toBe(0); // refunded
      expect(await listItems(db.app!, id)).toHaveLength(1); // the other process's piece
      expect(keysOf(id)).toHaveLength(0); // this upload's file was removed
    });

    it("repo: the hash only counts for its own student, and pieces saved without one are never compared", async () => {
      const a = await insertUser(db.app!, "HashA");
      const b = await insertUser(db.app!, "HashB");
      await ensureProfile(db.app!, a, "HashA");
      await ensureProfile(db.app!, b, "HashB");
      const sha = photoSha256(photo);
      const piece = (user: string, photoSha256?: string) =>
        addItem(db.app!, user, { imagePath: newPhotoKey("wardrobe", user), category: "top", colors: ["cream"], name: "Tee", aiTagged: false, photoSha256 }, 100);
      expect(await hasPhoto(db.app!, a, sha)).toBe(false);
      await piece(a, sha);
      expect(await hasPhoto(db.app!, a, sha)).toBe(true);
      expect(await hasPhoto(db.app!, b, sha)).toBe(false); // another student's photos never count
      await expect(piece(a, sha)).rejects.toBeInstanceOf(DuplicatePhoto);
      expect(await piece(b, sha)).not.toBeNull();
      // Like pieces from before the hash existed: no hash, no comparison.
      expect(await piece(a)).not.toBeNull();
      expect(await piece(a)).not.toBeNull();
      expect(await listItems(db.app!, a)).toHaveLength(3);
    });
  });

  it("simultaneous uploads can't go past the wardrobe cap (one lock per student)", async () => {
    const a = await insertUser(db.app!, "Cap");
    const b = await insertUser(db.app!, "Other");
    await ensureProfile(db.app!, a, "Cap");
    await ensureProfile(db.app!, b, "Other");
    const add = (user: string) =>
      addItem(db.app!, user, { imagePath: newPhotoKey("wardrobe", user), category: "top", colors: ["black"], name: "Tee", aiTagged: false }, 3);
    const results = await Promise.all(Array.from({ length: 10 }, () => add(a)));
    expect(results.filter(Boolean)).toHaveLength(3);
    expect(await listItems(db.app!, a)).toHaveLength(3);
    expect(await add(b)).not.toBeNull(); // another student's cap is separate
  });

  it("the review step can't be completed early", async () => {
    const a = app();
    const { cookie } = await student(a, "Rush");
    expect(((await (await call(a, cookie, "/api/onboarding/review/complete", { body: {} })).json()) as Json).error).toBe(WARDROBE_COPY.wrongStep);
  });
});
