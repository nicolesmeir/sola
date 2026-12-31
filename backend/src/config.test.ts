import { describe, expect, it } from "vitest";
import { chooseServices, loadConfig } from "./config.js";

const ok = {
  DATABASE_URL: "postgres://u:p@h/db",
  BETTER_AUTH_SECRET: "s".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
};

describe("loadConfig", () => {
  it("accepts a complete config and defaults the port", () => {
    expect(loadConfig(ok)).toMatchObject({ PORT: 4000, BETTER_AUTH_URL: "http://localhost:3000" });
  });

  it("rejects a short secret without echoing it", () => {
    try {
      loadConfig({ ...ok, BETTER_AUTH_SECRET: "tooshort-secret-value" });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toMatch(/BETTER_AUTH_SECRET/);
      expect((e as Error).message).not.toContain("tooshort-secret-value");
    }
  });

  it("rejects a missing database URL", () => {
    expect(() => loadConfig({ ...ok, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });
});

const bucket = {
  BUCKET_ENDPOINT: "https://storage.example.test",
  BUCKET_REGION: "auto",
  BUCKET_NAME: "photos",
  BUCKET_ACCESS_KEY_ID: "id",
  BUCKET_SECRET_ACCESS_KEY: "key",
};
const railway = { RAILWAY_ENVIRONMENT_NAME: "dev" };

describe("photo storage and AI (spending safeguards)", () => {
  it("deployed backends refuse the fakes and need the bucket", () => {
    expect(() => loadConfig({ ...ok, ...bucket, ...railway, AI_FAKE: "1" })).toThrow(/local development and tests only/);
    expect(() => loadConfig({ ...ok, ...bucket, ...railway, STORAGE_FAKE: "1" })).toThrow(/local development and tests only/);
    expect(() => loadConfig({ ...ok, ...bucket, ...railway, WEATHER_FAKE: "1" })).toThrow(/local development and tests only/);
    expect(() => loadConfig({ ...ok, ...railway })).toThrow(/BUCKET_ENDPOINT/);
    expect(() => loadConfig({ ...ok, NODE_ENV: "production" })).toThrow(/BUCKET_ENDPOINT/);
  });

  it("deployed: bucket, and Claude only when a key is set (otherwise off, never fake)", () => {
    const env = { ...ok, ...bucket, ...railway };
    expect(chooseServices(loadConfig(env), env)).toEqual({ storage: "bucket", ai: "off", weather: "open-meteo" });
    const withKey = { ...env, ANTHROPIC_API_KEY: "k" };
    expect(chooseServices(loadConfig(withKey), withKey)).toEqual({ storage: "bucket", ai: "claude", weather: "open-meteo" });
  });

  it("local and tests: fakes unless configured, and the fake flags always win", () => {
    expect(chooseServices(loadConfig(ok), ok)).toEqual({ storage: "memory", ai: "fake", weather: "open-meteo" });
    const all = { ...ok, ...bucket, ANTHROPIC_API_KEY: "k", AI_FAKE: "1", STORAGE_FAKE: "1", WEATHER_FAKE: "1" };
    expect(chooseServices(loadConfig(all), all)).toEqual({ storage: "memory", ai: "fake", weather: "fake" });
  });

  it("defaults the global daily limit to 40 and caps it", () => {
    expect(loadConfig(ok).AI_GLOBAL_DAILY_LIMIT).toBe(40);
    expect(() => loadConfig({ ...ok, AI_GLOBAL_DAILY_LIMIT: "100000" })).toThrow(/AI_GLOBAL_DAILY_LIMIT/);
  });
});
