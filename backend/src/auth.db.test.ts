import { createFakeWeatherClient } from "./weather/weather.js";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFakeStyleAnalyzer } from "./ai/style-analyzer.js";
import { createApp } from "./app.js";
import { CLIENT_IP_HEADER, createAuth } from "./auth.js";
import { createMemoryStorage } from "./storage/photos.js";
import { createTestDb, TEST_DATABASE_URL, type TestDb } from "./test/db.js";

const ORIGIN = "http://localhost:3000";
const answers = {
  aesthetic: ["quiet-luxury"],
  palette: ["warm-neutrals"],
  silhouette: ["tailored"],
  occasions: ["lectures"],
};

/** Each test gets its own "client IP", so rate limits never leak between tests. */
const newIp = () => `10.${[1, 2, 3].map(() => randomBytes(1)[0]).join(".")}`;
/** Lowercase, because Better Auth normalizes emails to lowercase. */
const email = (name: string) => `${name.toLowerCase()}.${randomBytes(4).toString("hex")}@example.test`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose JSON for assertions
type Json = any;
const json = async (res: Response): Promise<Json> => res.json();

describe.skipIf(!TEST_DATABASE_URL)("auth + profile API (real Postgres, restricted role)", () => {
  let db: TestDb;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
    const storage = createMemoryStorage();
    const auth = createAuth({ db: db.app!, secret: randomBytes(32).toString("hex"), baseURL: ORIGIN, storage });
    app = createApp({
      auth,
      db: db.app!,
      trustedOrigin: ORIGIN,
      storage,
      analyzer: createFakeStyleAnalyzer(),
      aiGlobalDailyLimit: 40, tagger: null, tagGlobalDailyLimit: 400, aiTestCounters: false, stylist: null, weather: createFakeWeatherClient(), outfitGlobalDailyLimit: 60,
    });
  });
  afterAll(async () => db?.cleanup());

  const call = (path: string, init: { method?: string; body?: unknown; cookie?: string; ip?: string; origin?: string | null } = {}) =>
    app.request(path, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: {
        "content-type": "application/json",
        [CLIENT_IP_HEADER]: init.ip ?? newIp(),
        ...(init.origin === null ? {} : { origin: init.origin ?? ORIGIN }),
        ...(init.cookie ? { cookie: init.cookie } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });

  const sessionCookie = (res: Response) => {
    const c = res.headers.getSetCookie().find((h) => h.startsWith("sola.session_token="));
    return c?.split(";")[0];
  };

  async function signUp(name = "Maya") {
    const address = email(name);
    const res = await call("/api/auth/sign-up/email", { body: { name, email: address, password: "correct-horse-1" } });
    expect(res.status).toBe(200);
    return { email: address, cookie: sessionCookie(res)! };
  }

  describe("sign-up", () => {
    it("creates the account, signs in, and creates the profile rows", async () => {
      const { cookie, email: address } = await signUp("Maya");
      expect(cookie).toMatch(/^sola\.session_token=/);
      const me = await call("/api/me", { cookie });
      expect(me.status).toBe(200);
      expect(await json(me)).toEqual({
        user: { name: "Maya", email: address },
        profile: { displayName: "Maya", onboardingStep: "style" },
      });
    });

    it("sets a session cookie that scripts can't read", async () => {
      const res = await call("/api/auth/sign-up/email", { body: { name: "Noa", email: email("noa"), password: "correct-horse-1" } });
      const header = res.headers.getSetCookie().find((h) => h.startsWith("sola.session_token="))!;
      expect(header).toMatch(/HttpOnly/i);
      expect(header).toMatch(/SameSite=Lax/i);
      expect(header).toMatch(/Path=\//i);
    });

    it("stores a password hash, never the password", async () => {
      const { email: address } = await signUp("Hila");
      const { rows } = await db.owner.query(
        `select a.password from account a join "user" u on u.id = a."userId" where u.email = $1`,
        [address],
      );
      expect(rows[0].password).toBeTruthy();
      expect(rows[0].password).not.toContain("correct-horse-1");
    });

    it("enforces the same rules as the form, server-side", async () => {
      const bad = [
        [{ name: "   ", email: email("x"), password: "correct-horse-1" }, "Please tell us your first name."],
        [{ name: "a".repeat(41), email: email("x"), password: "correct-horse-1" }, "Please use a shorter first name."],
        [{ name: "Maya", email: "not-an-email", password: "correct-horse-1" }, "Please enter a valid email address."],
        [{ name: "Maya", email: email("x"), password: "short" }, "Your password needs at least 8 characters."],
      ] as const;
      for (const [body, message] of bad) {
        const res = await call("/api/auth/sign-up/email", { body });
        expect(res.status, message).toBe(400);
        expect((await json(res)).message).toBe(message);
      }
    });

    it("trims the first name", async () => {
      const res = await call("/api/auth/sign-up/email", { body: { name: "  Tamar  ", email: email("tamar"), password: "correct-horse-1" } });
      const me = await call("/api/me", { cookie: sessionCookie(res) });
      expect((await json(me)).profile.displayName).toBe("Tamar");
    });

    it("refuses a second account with the same email", async () => {
      const { email: address } = await signUp("Dana");
      const res = await call("/api/auth/sign-up/email", { body: { name: "Dana", email: address, password: "another-pass-2" } });
      expect(res.status).toBe(422);
      expect((await json(res)).code).toBe("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
    });
  });

  describe("sign-in and sign-out", () => {
    it("signs in with the right password and rejects the wrong one", async () => {
      const { email: address } = await signUp("Lior");
      const good = await call("/api/auth/sign-in/email", { body: { email: address, password: "correct-horse-1" } });
      expect(good.status).toBe(200);
      expect(sessionCookie(good)).toBeTruthy();
      const bad = await call("/api/auth/sign-in/email", { body: { email: address, password: "wrong-password" } });
      expect(bad.status).toBe(401);
      expect((await json(bad)).code).toBe("INVALID_EMAIL_OR_PASSWORD");
    });

    it("gives the same answer for an unknown email as for a wrong password", async () => {
      const res = await call("/api/auth/sign-in/email", { body: { email: email("nobody"), password: "whatever-123" } });
      expect(res.status).toBe(401);
      expect((await json(res)).code).toBe("INVALID_EMAIL_OR_PASSWORD");
    });

    it("sign-out ends the session on the server", async () => {
      const { cookie } = await signUp("Yael");
      const out = await call("/api/auth/sign-out", { body: {}, cookie });
      expect(out.status).toBe(200);
      expect((await call("/api/me", { cookie })).status).toBe(401);
    });

    it("rejects a forged or tampered session cookie", async () => {
      const { cookie } = await signUp("Shir");
      expect((await call("/api/me", { cookie: `${cookie}x` })).status).toBe(401);
      expect((await call("/api/me", { cookie: "sola.session_token=made-up.value" })).status).toBe(401);
    });
  });

  describe("CSRF / origin checks", () => {
    it("auth endpoints reject requests from another origin or with no origin", async () => {
      const { cookie, email: address } = await signUp("Roni");
      for (const origin of ["https://evil.example", null]) {
        const out = await call("/api/auth/sign-out", { body: {}, cookie, origin });
        expect(out.status, `sign-out from ${origin}`).toBe(403);
        const signIn = await call("/api/auth/sign-in/email", { body: { email: address, password: "correct-horse-1" }, origin });
        expect(signIn.status, `sign-in from ${origin}`).toBe(403);
        const signUpRes = await call("/api/auth/sign-up/email", { body: { name: "X", email: email("x"), password: "correct-horse-1" }, origin });
        expect(signUpRes.status, `sign-up from ${origin}`).toBe(403);
      }
      expect((await call("/api/me", { cookie })).status).toBe(200); // still signed in
    });

    it("app routes reject state changes from another origin", async () => {
      const { cookie } = await signUp("Gal");
      const res = await call("/api/onboarding/style", { body: answers, cookie, origin: "https://evil.example" });
      expect(res.status).toBe(403);
      expect((await json(await call("/api/me", { cookie }))).profile.onboardingStep).toBe("style");
    });
  });

  describe("rate limiting", () => {
    it("blocks repeated sign-in attempts from one IP", async () => {
      const { email: address } = await signUp("Mor");
      const ip = newIp();
      const statuses = [];
      for (let i = 0; i < 7; i++) {
        const res = await call("/api/auth/sign-in/email", { body: { email: address, password: `guess-${i}-xyz` }, ip });
        statuses.push(res.status);
      }
      expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
      expect(statuses.slice(5)).toEqual([429, 429]);
    });
  });

  describe("onboarding and questionnaire", () => {
    it("saves step-1 answers and moves on to inspiration", async () => {
      const { cookie } = await signUp("Adi");
      const res = await call("/api/onboarding/style", { body: answers, cookie });
      expect(res.status).toBe(200);
      expect(await json(res)).toEqual({ step: "inspiration" });
      expect(await json(await call("/api/style/questionnaire", { cookie }))).toEqual({ answers });
    });

    it("re-saving step 1 never moves the user backwards", async () => {
      const { cookie } = await signUp("Ella");
      await call("/api/onboarding/style", { body: answers, cookie });
      const again = await call("/api/onboarding/style", { body: { ...answers, palette: ["earthy"] }, cookie });
      expect(await json(again)).toEqual({ step: "inspiration" });
    });

    it("rejects invalid answers without saving them", async () => {
      const { cookie } = await signUp("Neta");
      for (const body of [{}, { ...answers, aesthetic: [] }, { ...answers, extra: ["x"] }, "not json"]) {
        const res = await call("/api/onboarding/style", { body, cookie });
        expect(res.status).toBe(400);
      }
      expect(await json(await call("/api/style/questionnaire", { cookie }))).toEqual({ answers: {} });
      expect((await json(await call("/api/me", { cookie }))).profile.onboardingStep).toBe("style");
    });

    it("tells finished users onboarding is over", async () => {
      const { cookie, email: address } = await signUp("Lia");
      await db.owner.query(`update profiles set onboarding_step = 'done' where id = (select id from "user" where email = $1)`, [address]);
      const res = await call("/api/onboarding/style", { body: answers, cookie });
      expect(res.status).toBe(409);
    });

    it("lets users edit answers later without touching onboarding", async () => {
      const { cookie } = await signUp("Maya");
      const res = await call("/api/style/questionnaire", { method: "PUT", body: answers, cookie });
      expect(res.status).toBe(200);
      expect((await json(await call("/api/me", { cookie }))).profile.onboardingStep).toBe("style");
    });

    it("has no way to jump ahead in onboarding", async () => {
      const { cookie } = await signUp("Tom");
      for (const path of ["/api/onboarding/advance", "/api/onboarding/done", "/api/onboarding/review"]) {
        expect((await call(path, { body: { step: "done" }, cookie })).status, path).toBe(404);
      }
    });
  });

  describe("cross-account isolation", () => {
    it("each user only ever sees and changes their own data", async () => {
      const a = await signUp("Avital");
      const b = await signUp("Bar");
      await call("/api/onboarding/style", { body: answers, cookie: a.cookie });

      const bMe = await json(await call("/api/me", { cookie: b.cookie }));
      expect(bMe.user.email).toBe(b.email);
      expect(bMe.profile).toEqual({ displayName: "Bar", onboardingStep: "style" });
      expect(await json(await call("/api/style/questionnaire", { cookie: b.cookie }))).toEqual({ answers: {} });

      // B saving answers changes nothing for A.
      await call("/api/style/questionnaire", { method: "PUT", body: { ...answers, aesthetic: ["elevated-casual"] }, cookie: b.cookie });
      expect(await json(await call("/api/style/questionnaire", { cookie: a.cookie }))).toEqual({ answers });
    });

    it("ignores user ids smuggled into the request", async () => {
      const a = await signUp("Carmel");
      const b = await signUp("Dor");
      const { rows } = await db.owner.query(`select id from "user" where email = $1`, [a.email]);
      const res = await call("/api/style/questionnaire", {
        method: "PUT",
        body: { ...answers, userId: rows[0].id },
        cookie: b.cookie,
      });
      expect(res.status).toBe(400); // unknown keys are rejected outright
      expect(await json(await call("/api/style/questionnaire", { cookie: a.cookie }))).toEqual({ answers: {} });
    });
  });
});
