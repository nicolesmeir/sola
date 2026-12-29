import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFakeStyleAnalyzer } from "./ai/style-analyzer.js";
import { createApp } from "./app.js";
import { CLIENT_IP_HEADER, createAuth } from "./auth.js";
import { resetPassword } from "./password-reset.js";
import { createMemoryStorage } from "./storage/photos.js";
import { createTestDb, TEST_DATABASE_URL, type TestDb } from "./test/db.js";
import { createFakeWeatherClient } from "./weather/weather.js";

const ORIGIN = "http://localhost:3000";
const OLD = "correct-horse-1";
const newIp = () => `10.${[1, 2, 3].map(() => randomBytes(1)[0]).join(".")}`;
const email = (name: string) => `${name.toLowerCase()}.${randomBytes(4).toString("hex")}@example.test`;

describe.skipIf(!TEST_DATABASE_URL)("team password reset (real Postgres, restricted role)", () => {
  let db: TestDb;
  let auth: ReturnType<typeof createAuth>;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    db = await createTestDb({ withAppRole: true });
    auth = createAuth({ db: db.app!, secret: randomBytes(32).toString("hex"), baseURL: ORIGIN });
    app = createApp({
      auth,
      db: db.app!,
      trustedOrigin: ORIGIN,
      storage: createMemoryStorage(),
      analyzer: createFakeStyleAnalyzer(),
      aiGlobalDailyLimit: 40, tagger: null, tagGlobalDailyLimit: 400, aiTestCounters: false, stylist: null, weather: createFakeWeatherClient(), outfitGlobalDailyLimit: 60,
    });
  });
  afterAll(async () => db?.cleanup());

  const post = (path: string, body: unknown) =>
    app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, [CLIENT_IP_HEADER]: newIp() },
      body: JSON.stringify(body),
    });
  const me = (cookie: string) => app.request("/api/me", { headers: { cookie, [CLIENT_IP_HEADER]: newIp() } });
  const cookieOf = (res: Response) =>
    res.headers.getSetCookie().find((h) => h.startsWith("sola.session_token="))!.split(";")[0];

  async function signUp(name: string) {
    const address = email(name);
    const res = await post("/api/auth/sign-up/email", { name, email: address, password: OLD });
    expect(res.status).toBe(200);
    return { email: address, cookie: cookieOf(res) };
  }
  const signIn = (address: string, password: string) => post("/api/auth/sign-in/email", { email: address, password });

  it("the temporary password works, the old one doesn't, and open sessions end", async () => {
    const maya = await signUp("Maya");
    expect((await me(maya.cookie)).status).toBe(200);

    const result = await resetPassword(auth, maya.email, "sola-test-pass-word");
    expect(result).toEqual({ status: "reset", password: "sola-test-pass-word", sessionsEnded: 1 });

    expect((await me(maya.cookie)).status).toBe(401);
    expect((await signIn(maya.email, OLD)).status).toBe(401);
    const fresh = await signIn(maya.email, "sola-test-pass-word");
    expect(fresh.status).toBe(200);
    expect((await me(cookieOf(fresh))).status).toBe(200);
  });

  it("changes nothing for an unknown email", async () => {
    expect(await resetPassword(auth, email("nobody"))).toEqual({ status: "not-found" });
  });

  describe("cross-account isolation", () => {
    it("resetting one student leaves another student's password and session alone", async () => {
      const maya = await signUp("Maya");
      const noa = await signUp("Noa");

      expect((await resetPassword(auth, maya.email)).status).toBe("reset");

      expect((await me(noa.cookie)).status).toBe(200);
      expect((await signIn(noa.email, OLD)).status).toBe(200);
    });
  });
});
