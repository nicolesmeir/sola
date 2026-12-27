import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { CLIENT_IP_HEADER, createAuth } from "../auth.js";
import { createMemoryStorage, newPhotoKey } from "../storage/photos.js";
import { createTestDb, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { createFakeWeatherClient } from "../weather/weather.js";

const ORIGIN = "http://localhost:3000";
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose JSON for assertions
type Json = any;

describe.skipIf(!TEST_DATABASE_URL)("photos through SOLA's own address (real Postgres, restricted role)", () => {
  let db: TestDb;
  let app: ReturnType<typeof createApp>;
  const storage = createMemoryStorage();
  let jpeg: Buffer;

  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
    const auth = createAuth({ db: db.app!, secret: randomBytes(32).toString("hex"), baseURL: ORIGIN });
    app = createApp({
      auth, db: db.app!, trustedOrigin: ORIGIN, storage, analyzer: null, aiGlobalDailyLimit: 40, tagger: null,
      tagGlobalDailyLimit: 400, aiTestCounters: false, stylist: null, weather: createFakeWeatherClient(), outfitGlobalDailyLimit: 60,
    });
    jpeg = await sharp({ create: { width: 300, height: 400, channels: 3, background: "#c8a27a" } }).jpeg().toBuffer(); // ≥ the 100 px minimum
  });
  afterAll(async () => db?.cleanup());

  const headers = (cookie?: string) => ({ origin: ORIGIN, [CLIENT_IP_HEADER]: `10.2.${randomBytes(1)[0]}.${randomBytes(1)[0]}`, ...(cookie ? { cookie } : {}) });
  async function student() {
    const res = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { ...headers(), "content-type": "application/json" },
      body: JSON.stringify({ name: "Maya", email: `ph.${randomBytes(4).toString("hex")}@example.test`, password: "correct-horse-1" }),
    });
    const cookie = res.headers.getSetCookie().find((h) => h.startsWith("sola.session_token="))!.split(";")[0];
    const id = ((await (await app.request("/api/auth/get-session", { headers: headers(cookie) })).json()) as Json).user.id as string;
    return { cookie, id };
  }
  const photo = (key: string, cookie?: string, etag?: string) =>
    app.request(`/api/photos/${key}`, { headers: { ...headers(cookie), ...(etag ? { "if-none-match": etag } : {}) } });

  it("the owner gets her existing wardrobe and inspiration photos; browsers must re-check before reusing them", async () => {
    const maya = await student();
    // Photos stored before this change (keys and bytes untouched) are served as they are.
    for (const kind of ["wardrobe", "inspiration"] as const) {
      const key = newPhotoKey(kind, maya.id);
      await storage.put(key, jpeg);
      const res = await photo(key, maya.cookie);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/jpeg");
      expect(res.headers.get("cache-control")).toBe("private, no-cache");
      expect(res.headers.get("vary")).toBe("Cookie");
      expect(res.headers.get("etag")).toBe(`"${key.split("/")[2].replace(".jpg", "")}"`);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(Buffer.from(await res.arrayBuffer()).equals(jpeg)).toBe(true);
      // Re-check with the cached copy's ETag: the owner gets "not modified" (no bytes re-sent).
      const again = await photo(key, maya.cookie, res.headers.get("etag")!);
      expect(again.status).toBe(304);
      expect(again.headers.get("cache-control")).toBe("private, no-cache");
    }
  });

  it("a cached photo is never confirmed to anyone but its owner (logout or another account on the same device)", async () => {
    const maya = await student();
    const noa = await student();
    const key = newPhotoKey("wardrobe", maya.id);
    await storage.put(key, jpeg);
    const etag = (await photo(key, maya.cookie)).headers.get("etag")!;
    expect((await photo(key, undefined, etag)).status).toBe(401); // signed out
    expect((await photo(key, noa.cookie, etag)).status).toBe(404); // another student
  });

  it("another student, a signed-out visitor, a bad key or a missing photo get nothing", async () => {
    const maya = await student();
    const noa = await student();
    const key = newPhotoKey("wardrobe", maya.id);
    await storage.put(key, jpeg);

    expect((await photo(key, noa.cookie)).status).toBe(404); // not hers
    expect((await photo(key)).status).toBe(401); // not signed in
    const [, owner, file] = key.split("/");
    for (const bad of [`outfits/${owner}/${file}`, `wardrobe/${owner}/x.png`, `wardrobe/${owner}/../${file}`]) {
      expect((await photo(bad, maya.cookie)).status).toBe(404);
    }
    expect((await photo(newPhotoKey("wardrobe", maya.id), maya.cookie)).status).toBe(404); // hers, but not stored
  });

  it("pages list photos at SOLA's address, never the storage bucket", async () => {
    const maya = await student();
    await app.request("/api/onboarding/style", {
      method: "POST",
      headers: { ...headers(maya.cookie), "content-type": "application/json" },
      body: JSON.stringify({ aesthetic: ["quiet-luxury"], palette: ["warm-neutrals"], silhouette: ["tailored"], occasions: ["lectures"] }),
    });
    const form = new FormData();
    form.append("photo", new File([new Uint8Array(jpeg)], "look.jpg", { type: "image/jpeg" }));
    const up = (await (await app.request("/api/inspiration", { method: "POST", headers: headers(maya.cookie), body: form })).json()) as Json;
    expect(up.url).toBe(`/photos/${up.key}`);
    const view = (await (await app.request("/api/inspiration", { headers: headers(maya.cookie) })).json()) as Json;
    expect(view.photos.every((p: Json) => p.url.startsWith("/photos/inspiration/"))).toBe(true);
    expect((await photo(up.key, maya.cookie)).status).toBe(200);
  });
});
