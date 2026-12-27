import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { secureHeaders } from "hono/secure-headers";
import type { Auth } from "./auth.js";
import type { ClothingTagger } from "./ai/clothing-tagger.js";
import type { Stylist } from "./ai/stylist/agent.js";
import type { StyleAnalyzer } from "./ai/style-analyzer.js";
import type { TxDb } from "./db/repos/ai-usage.js";
import { accountSummary } from "./db/repos/account.js";
import { advanceOnboarding, ensureProfile, getProfile, getQuestionnaire, saveQuestionnaire } from "./db/repos/profiles.js";
import { answersSchema } from "./domain/questionnaire.js";
import { safeErrorSummary } from "./log.js";
import { inspirationRoutes } from "./routes/inspiration.js";
import { stylistRoutes } from "./routes/stylist.js";
import { wardrobeRoutes } from "./routes/wardrobe.js";
import type { PhotoStorage } from "./storage/photos.js";
import type { WeatherClient } from "./weather/weather.js";

/**
 * SOLA API. Private: only the frontend's server code calls it (over Railway's private
 * network in deployment), so it needs no public domain and no CORS.
 *
 * Every /api route except /api/auth/* requires a session. The user id always comes
 * from the verified session, never from the request body or URL.
 */
export type AppDeps = {
  auth: Auth;
  db: TxDb;
  trustedOrigin: string;
  storage: PhotoStorage;
  /** null when no Anthropic API key is configured (analysis switched off). */
  analyzer: StyleAnalyzer | null;
  aiGlobalDailyLimit: number;
  /** null when no Anthropic API key is configured (students tag pieces themselves). */
  tagger: ClothingTagger | null;
  tagGlobalDailyLimit: number;
  /** True with the fake AI: its calls are counted apart from live students'. */
  aiTestCounters: boolean;
  /** null when no Anthropic API key is configured (the stylist says it's off). */
  stylist: Stylist | null;
  weather: WeatherClient;
  outfitGlobalDailyLimit: number;
};
type Env = { Variables: { user: { id: string; name: string; email: string } } };

/** Photo uploads (one re-encoded photo per request) may be larger than other requests. */
export const UPLOAD_PATHS = ["/api/inspiration", "/api/wardrobe"];
const KB = 1024;

export function createApp({
  auth,
  db,
  trustedOrigin,
  storage,
  analyzer,
  aiGlobalDailyLimit,
  tagger,
  tagGlobalDailyLimit,
  aiTestCounters,
  stylist,
  weather,
  outfitGlobalDailyLimit,
}: AppDeps) {
  const app = new Hono<Env>();

  app.use(secureHeaders());
  const tooLarge = bodyLimit({ maxSize: 32 * KB, onError: (c) => c.json({ error: "Request too large" }, 413) });
  const uploadLimit = bodyLimit({
    maxSize: 10 * KB * KB,
    onError: (c) => c.json({ error: "Please use photos under 8 MB." }, 413),
  });
  app.use("/api/*", (c, next) =>
    (c.req.method === "POST" && UPLOAD_PATHS.includes(c.req.path) ? uploadLimit : tooLarge)(c, next),
  );

  /** Liveness check for Railway and the E2E suite. Never returns internals. */
  app.get("/health", (c) => c.json({ status: "ok" }));

  /**
   * Every state-changing request (auth included) must carry the SOLA frontend's exact
   * Origin. Better Auth doesn't origin-check every endpoint (e.g. sign-out), so this
   * applies to all of them, as defense in depth on top of the backend being private.
   */
  const requireTrustedOrigin = createMiddleware<Env>(async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD" && c.req.header("origin") !== trustedOrigin) {
      return c.json({ error: "Forbidden" }, 403);
    }
    await next();
  });

  // Better Auth: sign-up, sign-in, sign-out, session.
  app.on(["GET", "POST"], "/api/auth/*", requireTrustedOrigin, (c) => auth.handler(c.req.raw));

  const requireUser = createMiddleware<Env>(async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "Not signed in" }, 401);
    c.set("user", { id: session.user.id, name: session.user.name, email: session.user.email });
    await next();
  });

  for (const path of ["/api/me", "/api/style/*", "/api/onboarding/*", "/api/inspiration", "/api/inspiration/*", "/api/wardrobe", "/api/wardrobe/*", "/api/stylist", "/api/stylist/*", "/api/outfits/*", "/api/weather/*", "/api/profile/*", "/api/account/*"]) {
    app.use(path, requireTrustedOrigin, requireUser);
  }

  const readJson = async (req: Request): Promise<unknown> => {
    try {
      return await req.json();
    } catch {
      return undefined;
    }
  };

  /** The signed-in user and where they are in onboarding. Repairs a missing profile. */
  app.get("/api/me", async (c) => {
    const user = c.get("user");
    let profile = await getProfile(db, user.id);
    if (!profile) {
      await ensureProfile(db, user.id, user.name);
      profile = await getProfile(db, user.id);
    }
    return c.json({ user: { name: user.name, email: user.email }, profile });
  });

  /** Account page: what deleting the account would remove (counts only). */
  app.get("/api/account/summary", async (c) => {
    return c.json(await accountSummary(db, c.get("user").id));
  });

  app.get("/api/style/questionnaire", async (c) => {
    return c.json({ answers: await getQuestionnaire(db, c.get("user").id) });
  });

  /** Edit answers later (style profile page). Doesn't change onboarding. */
  app.put("/api/style/questionnaire", async (c) => {
    const parsed = answersSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return c.json({ error: "Please answer every question." }, 400);
    await saveQuestionnaire(db, c.get("user").id, parsed.data);
    return c.json({ ok: true });
  });

  /**
   * Onboarding step 1: save answers and move on to inspiration in one go. There is no
   * generic "advance" endpoint, so a client can't skip steps it hasn't completed.
   */
  app.post("/api/onboarding/style", async (c) => {
    const user = c.get("user");
    const profile = await getProfile(db, user.id);
    if (!profile) return c.json({ error: "Profile not found" }, 404);
    if (profile.onboardingStep === "done") return c.json({ error: "Onboarding already finished", step: "done" }, 409);

    const parsed = answersSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return c.json({ error: "Please answer every question." }, 400);

    await saveQuestionnaire(db, user.id, parsed.data);
    const step = await advanceOnboarding(db, user.id, "inspiration");
    return c.json({ step });
  });

  app.route("/", inspirationRoutes({ db, storage, analyzer, aiGlobalDailyLimit, aiTestCounters }));
  app.route("/", wardrobeRoutes({ db, storage, tagger, tagGlobalDailyLimit, aiTestCounters }));
  app.route("/", stylistRoutes({ db, storage, stylist, weather, outfitGlobalDailyLimit, aiTestCounters }));

  app.notFound((c) => c.json({ error: "Not found" }, 404));

  app.onError((err, c) => {
    // One sanitized line only: never the error object (it can carry DB connection details
    // or user data). Path without query string.
    console.error(`[api] ${c.req.method} ${c.req.path} failed: ${safeErrorSummary(err)}`);
    return c.json({ error: "Something went wrong" }, 500);
  });

  return app;
}
