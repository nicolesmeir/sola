import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { createClaudeClothingTagger, createFakeClothingTagger } from "./ai/clothing-tagger.js";
import { createSpendGuard } from "./ai/spend-guard.js";
import { createClaudeStylist, createFakeStylist } from "./ai/stylist/agent.js";
import type { AiFeature } from "./db/repos/ai-spend.js";
import { createClaudeStyleAnalyzer, createFakeStyleAnalyzer } from "./ai/style-analyzer.js";
import { chooseServices, loadConfig } from "./config.js";
import { getPool } from "./db/pool.js";
import { assertDifferentUsers, assertRestrictedRole, scrubMigrationCredentials } from "./db/runtime-guard.js";
import { safeErrorSummary } from "./log.js";
import { createBucketStorage, createMemoryStorage } from "./storage/photos.js";
import { createFakeWeatherClient, createOpenMeteoClient } from "./weather/weather.js";

// Last resort: never let Node print a raw error object (it can carry DB connection details).
for (const event of ["uncaughtException", "unhandledRejection"] as const) {
  process.on(event, (err) => {
    console.error(`[fatal] ${event}: ${safeErrorSummary(err)}`);
    process.exit(1);
  });
}

// Owner credentials are for migrations only: drop them before anything else can read them.
const migrationUser = scrubMigrationCredentials();

let config: ReturnType<typeof loadConfig>;
let db: ReturnType<typeof getPool>;
try {
  config = loadConfig();
  assertDifferentUsers(config.DATABASE_URL, migrationUser);
  db = getPool();
  await assertRestrictedRole(db);
} catch (err) {
  console.error(`[startup] ${safeErrorSummary(err)}`);
  process.exit(1);
}

const services = chooseServices(config);
const storage =
  services.storage === "bucket"
    ? createBucketStorage({
        endpoint: config.BUCKET_ENDPOINT!,
        region: config.BUCKET_REGION!,
        bucket: config.BUCKET_NAME!,
        accessKeyId: config.BUCKET_ACCESS_KEY_ID!,
        secretAccessKey: config.BUCKET_SECRET_ACCESS_KEY!,
      })
    : createMemoryStorage();
const auth = createAuth({ db, secret: config.BETTER_AUTH_SECRET, baseURL: config.BETTER_AUTH_URL, storage });
// Every Claude call goes through the persistent AI budget (ai_spend), per feature.
const spend = (feature: AiFeature) =>
  createSpendGuard(db, { budgetUsd: config.AI_TOTAL_BUDGET_USD, test: services.ai === "fake", feature });
const analyzer =
  services.ai === "claude"
    ? createClaudeStyleAnalyzer(config.ANTHROPIC_API_KEY!, { spend: spend("analysis") })
    : services.ai === "fake"
      ? createFakeStyleAnalyzer()
      : null;
const stylist =
  services.ai === "claude"
    ? createClaudeStylist(config.ANTHROPIC_API_KEY!, { model: config.AI_STYLIST_MODEL, spend: spend("outfits") })
    : services.ai === "fake"
      ? createFakeStylist()
      : null;
const weather = services.weather === "fake" ? createFakeWeatherClient() : createOpenMeteoClient();
const tagger =
  services.ai === "claude"
    ? createClaudeClothingTagger(config.ANTHROPIC_API_KEY!, { spend: spend("tag") })
    : services.ai === "fake"
      ? createFakeClothingTagger()
      : null;

const app = createApp({
  auth,
  db,
  trustedOrigin: new URL(config.BETTER_AUTH_URL).origin,
  storage,
  analyzer,
  aiGlobalDailyLimit: config.AI_GLOBAL_DAILY_LIMIT,
  tagger,
  tagGlobalDailyLimit: config.AI_TAG_GLOBAL_DAILY_LIMIT,
  // Fake-AI runs (local, tests) count apart from live students' daily budgets.
  aiTestCounters: services.ai === "fake",
  stylist,
  weather,
  outfitGlobalDailyLimit: config.AI_OUTFIT_GLOBAL_DAILY_LIMIT,
});

// "::" accepts IPv4 and IPv6, so Railway's private network (backend.railway.internal) can reach it.
serve({ fetch: app.fetch, port: config.PORT, hostname: "::" }, (info) => {
  console.log(`SOLA backend listening on port ${info.port}`);
});
