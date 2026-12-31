import { expect, test } from "@playwright/test";

const backend = process.env.E2E_BACKEND_URL;

test.describe("backend API", () => {
  test.skip(!backend, "backend is private when testing a deployed environment; set E2E_BACKEND_URL to include it");
  // The API is viewport-independent, so it runs once.
  test.skip(({ isMobile }) => isMobile, "API checks run on the desktop project only");

  test("health check responds", async ({ request }) => {
    const res = await request.get(`${backend}/health`);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  });

  test("unknown routes return a plain 404", async ({ request }) => {
    const res = await request.get(`${backend}/does-not-exist`);
    expect(res.status()).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });
});
