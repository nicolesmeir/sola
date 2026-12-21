import { createFakeWeatherClient } from "./weather/weather.js";
import { describe, expect, it, vi } from "vitest";
import { createFakeStyleAnalyzer } from "./ai/style-analyzer.js";
import { createApp, type AppDeps } from "./app.js";
import { createMemoryStorage } from "./storage/photos.js";

const ORIGIN = "http://localhost:3000";

/** A stub app: no database, and Better Auth replaced by a fake that never finds a session. */
function stubApp() {
  const getSession = vi.fn().mockResolvedValue(null);
  const deps = {
    auth: { handler: vi.fn(), api: { getSession } },
    db: { query: vi.fn() },
    trustedOrigin: ORIGIN,
    storage: createMemoryStorage(),
    analyzer: createFakeStyleAnalyzer(),
    aiGlobalDailyLimit: 40, tagger: null, tagGlobalDailyLimit: 400, aiTestCounters: false, stylist: null, weather: createFakeWeatherClient(), outfitGlobalDailyLimit: 60,
  } as unknown as AppDeps;
  return { app: createApp(deps), getSession, deps };
}

describe("GET /health", () => {
  it("reports ok", async () => {
    const res = await stubApp().app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("sends security headers", async () => {
    const res = await stubApp().app.request("/health");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
  });
});

describe("unknown routes", () => {
  it("return a JSON 404 without internals", async () => {
    const res = await stubApp().app.request("/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });
});

describe("protected routes", () => {
  it("need a session", async () => {
    const { app, deps } = stubApp();
    for (const path of ["/api/me", "/api/style/questionnaire", "/api/inspiration"]) {
      const res = await app.request(path);
      expect(res.status, path).toBe(401);
    }
    expect(deps.db.query).not.toHaveBeenCalled();
  });

  it("reject state changes from another origin before checking the session", async () => {
    const { app, getSession } = stubApp();
    for (const origin of [undefined, "https://evil.example", "http://localhost:3000.evil.example"]) {
      const res = await app.request("/api/onboarding/style", {
        method: "POST",
        headers: { "content-type": "application/json", ...(origin ? { origin } : {}) },
        body: "{}",
      });
      expect(res.status, String(origin)).toBe(403);
    }
    expect(getSession).not.toHaveBeenCalled();
  });

  it("reject oversized bodies", async () => {
    const res = await stubApp().app.request("/api/style/questionnaire", {
      method: "PUT",
      headers: { "content-type": "application/json", origin: ORIGIN, "content-length": String(64 * 1024) },
      body: "x".repeat(64 * 1024),
    });
    expect(res.status).toBe(413);
  });

  it("protect the inspiration and analysis routes (origin, then session)", async () => {
    const { app, getSession } = stubApp();
    for (const [method, path] of [
      ["POST", "/api/inspiration"],
      ["DELETE", "/api/inspiration"],
      ["POST", "/api/onboarding/inspiration/analyze"],
      ["POST", "/api/onboarding/inspiration/complete"],
    ]) {
      expect((await app.request(path, { method, headers: { origin: "https://evil.example" } })).status, path).toBe(403);
      expect((await app.request(path, { method, headers: { origin: ORIGIN } })).status, path).toBe(401);
    }
    expect(getSession).toHaveBeenCalledTimes(4);
  });

  it("allow photo-sized bodies only on the upload route", async () => {
    const big = { method: "POST", headers: { origin: ORIGIN, "content-length": String(2 * 1024 * 1024) }, body: "x".repeat(2 * 1024 * 1024) };
    expect((await stubApp().app.request("/api/inspiration", big)).status).toBe(401); // passes the size check
    expect((await stubApp().app.request("/api/onboarding/inspiration/analyze", big)).status).toBe(413);
    const huge = { ...big, headers: { ...big.headers, "content-length": String(11 * 1024 * 1024) }, body: "x".repeat(11 * 1024 * 1024) };
    expect((await stubApp().app.request("/api/inspiration", huge)).status).toBe(413);
  });
});
