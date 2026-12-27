import { STYLIST_MODELS } from "./ai/stylist/agent.js";
import { z } from "zod";

const flag = z.enum(["1"]).optional();

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required (pooled sola_app connection)"),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  /** The frontend's public URL, e.g. http://localhost:3000. Auth cookies and origin checks use it. */
  BETTER_AUTH_URL: z.url("BETTER_AUTH_URL must be the frontend's public URL"),

  /** Claude API key (server-side only). Without it, style analysis is switched off. */
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  /** Spending safeguard: Claude style analyses per UTC day for all students together. */
  AI_GLOBAL_DAILY_LIMIT: z.coerce.number().int().min(0).max(500).default(40),
  /** Spending safeguard: Haiku clothing tags per UTC day for all students together. */
  AI_TAG_GLOBAL_DAILY_LIMIT: z.coerce.number().int().min(0).max(5000).default(400),
  /** Spending safeguard: outfit requests per UTC day for all students together. */
  AI_OUTFIT_GLOBAL_DAILY_LIMIT: z.coerce.number().int().min(0).max(1000).default(60),
  /**
   * Persistent spending safeguard: the most SOLA may spend on Claude in total (US dollars,
   * across restarts). Default = the $4.85 Anthropic balance on 2026-12-26 minus the $0.50
   * verification reserve. Every call reserves its worst case first and is refused past it.
   */
  AI_TOTAL_BUDGET_USD: z.coerce.number().min(0).max(100).default(4.35),
  /** The stylist's model: Opus 5.5 (default) or Haiku 5.5 (switch only with the user's approval). */
  AI_STYLIST_MODEL: z.enum(STYLIST_MODELS).default("claude-opus-5-5"),

  /** Private Railway Bucket for photos (Railway reference variables). */
  BUCKET_ENDPOINT: z.url().optional(),
  BUCKET_REGION: z.string().min(1).optional(),
  BUCKET_NAME: z.string().min(1).optional(),
  BUCKET_ACCESS_KEY_ID: z.string().min(1).optional(),
  BUCKET_SECRET_ACCESS_KEY: z.string().min(1).optional(),

  /** Local development and tests only: fake AI (never calls the paid API) and in-memory photos. */
  AI_FAKE: flag,
  STORAGE_FAKE: flag,
  /** Local development and tests only: fake weather (no calls to Open-Meteo). */
  WEATHER_FAKE: flag,
});

export type Config = z.infer<typeof schema>;

/** Railway sets these in every deployed service; tests and local runs don't. */
export function isDeployed(env: NodeJS.ProcessEnv): boolean {
  return Boolean(env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_ENVIRONMENT_NAME || env.NODE_ENV === "production");
}

const BUCKET_VARS = ["BUCKET_ENDPOINT", "BUCKET_REGION", "BUCKET_NAME", "BUCKET_ACCESS_KEY_ID", "BUCKET_SECRET_ACCESS_KEY"] as const;

export function hasBucket(c: Config): boolean {
  return BUCKET_VARS.every((k) => Boolean(c[k]));
}

/** Reads and validates the environment. Fails fast at startup, without echoing values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid backend configuration (see backend/.env.example): ${problems}`);
  }
  const c = parsed.data;
  if (isDeployed(env)) {
    // A deployed backend never fakes AI or storage, and always stores photos in the bucket.
    if (c.AI_FAKE || c.STORAGE_FAKE || c.WEATHER_FAKE) {
      throw new Error("Invalid backend configuration: AI_FAKE/STORAGE_FAKE/WEATHER_FAKE are for local development and tests only");
    }
    if (!hasBucket(c)) throw new Error(`Invalid backend configuration: deployed backends need ${BUCKET_VARS.join(", ")}`);
  }
  return c;
}

export type Services = { storage: "bucket" | "memory"; ai: "claude" | "fake" | "off"; weather: "open-meteo" | "fake" };

/**
 * Which photo store and AI to use. Deployed: the bucket, and Claude only if a key is set
 * (otherwise analysis is off). Local/tests: fakes when asked or when nothing is configured,
 * so a local run or CI never spends money by accident.
 */
export function chooseServices(c: Config, env: NodeJS.ProcessEnv = process.env): Services {
  const deployed = isDeployed(env);
  const storage = !c.STORAGE_FAKE && (deployed || hasBucket(c)) ? "bucket" : "memory";
  const ai = c.AI_FAKE ? "fake" : c.ANTHROPIC_API_KEY ? "claude" : deployed ? "off" : "fake";
  const weather = c.WEATHER_FAKE ? "fake" : "open-meteo";
  return { storage, ai, weather };
}
