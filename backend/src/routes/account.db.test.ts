import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFakeClothingTagger } from "../ai/clothing-tagger.js";
import { createFakeStyleAnalyzer } from "../ai/style-analyzer.js";
import { createApp } from "../app.js";
import { CLIENT_IP_HEADER, createAuth } from "../auth.js";
import { accountSummary, listPhotoKeys } from "../db/repos/account.js";
import { createMemoryStorage } from "../storage/photos.js";
import { createTestDb, TEST_DATABASE_URL, type TestDb } from "../test/db.js";
import { createFakeWeatherClient } from "../weather/weather.js";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct-horse-1";
const answers = { aesthetic: ["quiet-luxury"], palette: ["warm-neutrals"], silhouette: ["tailored"], occasions: ["lectures"] };
/** Every app table that holds a student's rows (all "on delete cascade" from "user"). */
const USER_TABLES = ["profiles", "style_profiles", "clothing_items", "outfit_requests", "outfits", "chat_messages", "events", "session", "account"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose JSON for assertions
type Json = any;

describe.skipIf(!TEST_DATABASE_URL)("account page: rename, change password, delete account (real Postgres, restricted role)", () => {
  let db: TestDb;
  let app: ReturnType<typeof createApp>;
  const storage = createMemoryStorage();
  let photo: Buffer;

  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
    const auth = createAuth({ db: db.app!, secret: randomBytes(32).toString("hex"), baseURL: ORIGIN, storage });
    app = createApp({
      auth,
      db: db.app!,
      trustedOrigin: ORIGIN,
      storage,
      analyzer: createFakeStyleAnalyzer(),
      aiGlobalDailyLimit: 40,
      tagger: createFakeClothingTagger(),
      tagGlobalDailyLimit: 400,
      aiTestCounters: true,
      stylist: null,
      weather: createFakeWeatherClient(),
      outfitGlobalDailyLimit: 60,
    });
    photo = await sharp({ create: { width: 600, height: 800, channels: 3, background: "#f3ede2" } }).jpeg().toBuffer();
  });
  afterAll(async () => db?.cleanup());

  /** Each request gets its own client IP, so the per-IP rate limits never leak between tests. */
  const headers = (cookie?: string) => ({
    origin: ORIGIN,
    [CLIENT_IP_HEADER]: `10.9.${randomBytes(1)[0]}.${randomBytes(1)[0]}`,
    ...(cookie ? { cookie } : {}),
  });
  const call = (cookie: string | undefined, path: string, body?: unknown) =>
    app.request(path, {
      method: body === undefined ? "GET" : "POST",
      headers: { ...headers(cookie), "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const sessionCookie = (res: Response) =>
    res.headers.getSetCookie().find((h) => h.startsWith("sola.session_token="))?.split(";")[0];
  const uploadTo = (path: string, cookie: string) => {
    const form = new FormData();
    form.append("photo", new File([new Uint8Array(photo)], "photo.jpg", { type: "image/jpeg" }));
    return app.request(path, { method: "POST", headers: headers(cookie), body: form });
  };
  const signIn = (email: string, password: string) => call(undefined, "/api/auth/sign-in/email", { email, password });

  /** A student with 1 inspiration look and 2 clothing pieces. */
  async function student(name: string) {
    const email = `${name.toLowerCase()}.${randomBytes(4).toString("hex")}@example.test`;
    const res = await call(undefined, "/api/auth/sign-up/email", { name, email, password: PASSWORD });
    expect(res.status).toBe(200);
    const cookie = sessionCookie(res)!;
    expect((await call(cookie, "/api/onboarding/style", answers)).status).toBe(200);
    expect((await uploadTo("/api/inspiration", cookie)).status).toBe(201);
    expect((await call(cookie, "/api/onboarding/inspiration/complete", { skipAnalysis: true })).status).toBe(200);
    for (let i = 0; i < 2; i++) expect((await uploadTo("/api/wardrobe", cookie)).status).toBe(201);
    const id = ((await (await call(cookie, "/api/auth/get-session")).json()) as Json).user.id as string;
    return { email, cookie, id };
  }

  async function rowsOf(userId: string) {
    let total = 0;
    for (const table of USER_TABLES) {
      const column = table === "profiles" ? "id" : table === "session" || table === "account" ? `"userId"` : "user_id";
      const { rows } = await db.owner.query<{ n: string }>(`select count(*) as n from "${table}" where ${column} = $1`, [userId]);
      total += Number(rows[0].n);
    }
    return total;
  }

  describe("summary", () => {
    it("counts only the student's own pieces, looks and outfits", async () => {
      const a = await student("Noa");
      await student("Other");
      const res = await call(a.cookie, "/api/account/summary");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ pieces: 2, inspiration: 1, outfits: 0 });
      expect(await accountSummary(db.app!, a.id)).toEqual({ pieces: 2, inspiration: 1, outfits: 0 });
      expect(await listPhotoKeys(db.app!, a.id)).toHaveLength(3);
      expect((await listPhotoKeys(db.app!, a.id)).every((k) => k.includes(`/${a.id}/`))).toBe(true);
    });

    it("needs a session", async () => {
      expect((await call(undefined, "/api/account/summary")).status).toBe(401);
    });
  });

  describe("rename", () => {
    it("changes the account name and the profile's display name", async () => {
      const a = await student("Maya");
      expect((await call(a.cookie, "/api/auth/update-user", { name: "  Noor " })).status).toBe(200);
      const me = (await (await call(a.cookie, "/api/me")).json()) as Json;
      expect(me.user.name).toBe("Noor");
      expect(me.profile.displayName).toBe("Noor");
    });

    it("refuses an empty or long name, and any field other than the name", async () => {
      const a = await student("Lia");
      const empty = await call(a.cookie, "/api/auth/update-user", { name: "   " });
      expect(empty.status).toBe(400);
      expect(((await empty.json()) as Json).message).toBe("Please tell us your first name.");
      expect((await call(a.cookie, "/api/auth/update-user", { name: "x".repeat(41) })).status).toBe(400);
      expect((await call(a.cookie, "/api/auth/update-user", { name: "Lia", image: "https://evil.example/x.png" })).status).toBe(400);
      expect(((await (await call(a.cookie, "/api/me")).json()) as Json).user.name).toBe("Lia");
    });
  });

  describe("change password", () => {
    it("needs the current password", async () => {
      const a = await student("Dana");
      expect((await call(a.cookie, "/api/auth/change-password", { currentPassword: "wrong-password-9", newPassword: "new-password-22" })).status).toBe(400);
      expect((await signIn(a.email, PASSWORD)).status).toBe(200);
    });

    it("follows the sign-up rules for the new password", async () => {
      const a = await student("Rina");
      const short = await call(a.cookie, "/api/auth/change-password", { currentPassword: PASSWORD, newPassword: "short" });
      expect(short.status).toBe(400);
      expect(((await short.json()) as Json).message).toBe("Your password needs at least 8 characters.");
    });

    it("changes it, keeps this device signed in and signs out the others", async () => {
      const a = await student("Yael");
      const otherDevice = sessionCookie(await signIn(a.email, PASSWORD))!;
      const res = await call(a.cookie, "/api/auth/change-password", { currentPassword: PASSWORD, newPassword: "new-password-22" });
      expect(res.status).toBe(200);
      const thisDevice = sessionCookie(res)!;
      expect((await call(thisDevice, "/api/me")).status).toBe(200);
      expect((await call(otherDevice, "/api/me")).status).toBe(401);
      expect((await signIn(a.email, PASSWORD)).status).toBe(401);
      expect((await signIn(a.email, "new-password-22")).status).toBe(200);
    });
  });

  describe("delete account", () => {
    it("always needs the password, even with a fresh session", async () => {
      const a = await student("Tal");
      expect((await call(a.cookie, "/api/auth/delete-user", {})).status).toBe(400);
      expect((await call(a.cookie, "/api/auth/delete-user", { password: "wrong-password-9" })).status).toBe(400);
      expect((await call(a.cookie, "/api/me")).status).toBe(200);
      expect(await rowsOf(a.id)).toBeGreaterThan(0);
      expect(await listPhotoKeys(db.app!, a.id)).toHaveLength(3);
    });

    it("has no email-link deletion", async () => {
      const a = await student("Gal");
      expect((await call(a.cookie, "/api/auth/delete-user/callback?token=x")).status).toBe(404);
    });

    it("deletes her photos and every row, signs her out, and leaves other students alone", async () => {
      const a = await student("Shir");
      const b = await student("Mor");
      const aKeys = await listPhotoKeys(db.app!, a.id);
      const bKeys = await listPhotoKeys(db.app!, b.id);

      const res = await call(a.cookie, "/api/auth/delete-user", { password: PASSWORD });
      expect(res.status).toBe(200);
      expect(res.headers.getSetCookie().some((h) => h.startsWith("sola.session_token=;") || /sola\.session_token=.*Max-Age=0/i.test(h))).toBe(true);

      expect(storage.keys().filter((k) => aKeys.includes(k))).toEqual([]);
      expect(await rowsOf(a.id)).toBe(0);
      expect((await call(a.cookie, "/api/me")).status).toBe(401);
      expect((await signIn(a.email, PASSWORD)).status).toBe(401);

      expect(storage.keys().filter((k) => bKeys.includes(k))).toHaveLength(bKeys.length);
      expect(await accountSummary(db.app!, b.id)).toEqual({ pieces: 2, inspiration: 1, outfits: 0 });
      expect((await call(b.cookie, "/api/me")).status).toBe(200);
    });
  });
});
