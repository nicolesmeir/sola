/**
 * Regression tests for HTTPS cookie deletion. Browsers ignore a Set-Cookie for a
 * `__Secure-` cookie unless it carries `Secure`, deletions included. These tests use
 * Next's real cookie serializer and check the headers a browser would receive.
 */
import { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let responseHeaders: Headers;
let jar: ResponseCookies;
vi.mock("next/headers", () => ({
  cookies: async () => jar,
  headers: async () => new Headers(),
}));

const { clearAuthCookies, relayAuthCookies } = await import("./backend");

/** The Set-Cookie headers the browser would get, keyed by cookie name. */
function sent() {
  return Object.fromEntries(responseHeaders.getSetCookie().map((h) => [h.split("=")[0], h]));
}

beforeEach(() => {
  responseHeaders = new Headers();
  jar = new ResponseCookies(responseHeaders);
});

describe("clearAuthCookies", () => {
  it("deletes the __Secure- session cookie with Secure, so browsers accept the deletion", async () => {
    await clearAuthCookies();
    const secure = sent()["__Secure-sola.session_token"];
    expect(secure).toMatch(/^__Secure-sola\.session_token=;/);
    expect(secure).toMatch(/; Secure/i);
    expect(secure).toMatch(/; Path=\//i);
    expect(secure).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });

  it("also deletes the plain-HTTP cookie name (local development)", async () => {
    await clearAuthCookies();
    const plain = sent()["sola.session_token"];
    expect(plain).toMatch(/^sola\.session_token=;/);
    expect(plain).toMatch(/; Path=\//i);
    expect(plain).not.toMatch(/; Secure/i); // works over http://localhost
  });
});

describe("relayAuthCookies", () => {
  it("relays Better Auth's sign-out deletion with Secure for __Secure- cookies", async () => {
    await relayAuthCookies(
      new Response(null, { headers: { "set-cookie": "__Secure-sola.session_token=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax" } }),
    );
    expect(sent()["__Secure-sola.session_token"]).toMatch(/; Secure/i);
  });

  it("keeps Secure on __Secure- cookies even if the backend header omitted it", async () => {
    await relayAuthCookies(new Response(null, { headers: { "set-cookie": "__Secure-sola.session_token=abc.def; Max-Age=604800; Path=/" } }));
    const c = sent()["__Secure-sola.session_token"];
    expect(c).toMatch(/^__Secure-sola\.session_token=abc\.def;/);
    expect(c).toMatch(/; Secure/i);
    expect(c).toMatch(/; HttpOnly/i);
    expect(c).toMatch(/SameSite=lax/i);
  });

  it("ignores cookies that aren't SOLA auth cookies", async () => {
    await relayAuthCookies(new Response(null, { headers: { "set-cookie": "tracker=1; Path=/" } }));
    expect(sent()).toEqual({});
  });
});
