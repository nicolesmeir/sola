// Unit tests for the smoke checks' pure helpers (no network). Run: node --test scripts/
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  backendExposure,
  baseUrl,
  cookieExpired,
  cookieProblems,
  indexingProblems,
  missingSecurityHeaders,
  parseSetCookie,
  PUBLIC_PAGES,
  redirectsTo,
  robotsMeta,
  SECURITY_HEADERS,
} from "./smoke.mjs";

const good = {
  "x-frame-options": "DENY",
  "content-security-policy": "frame-ancestors 'none'; base-uri 'self'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=63072000",
  "permissions-policy": "camera=(), microphone=()",
  "cross-origin-opener-policy": "same-origin",
};

test("all seven security headers pass when present", () => {
  assert.equal(Object.keys(SECURITY_HEADERS).length, 7);
  assert.deepEqual(missingSecurityHeaders(new Headers(good)), []);
});

test("missing or weakened security headers are named", () => {
  const h = new Headers({ ...good, "x-frame-options": "SAMEORIGIN", "strict-transport-security": "max-age=60" });
  h.delete("referrer-policy");
  assert.deepEqual(missingSecurityHeaders(h).sort(), ["referrer-policy", "strict-transport-security", "x-frame-options"]);
});

test("parses a Set-Cookie line, attribute names case-insensitively", () => {
  const c = parseSetCookie("__Secure-sola.session_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; Secure; HttpOnly; SameSite=lax");
  assert.equal(c.name, "__Secure-sola.session_token");
  assert.equal(c.value, "");
  assert.equal(c.attrs.secure, true);
  assert.equal(c.attrs.httponly, true);
  assert.equal(c.attrs.samesite, "lax");
  assert.equal(c.attrs.path, "/");
  assert.equal(c.attrs.expires, "Thu, 01 Jan 1970 00:00:00 GMT");
});

test("a correctly deleted session cookie has no problems", () => {
  assert.deepEqual(cookieProblems(parseSetCookie("__Secure-sola.session_token=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax")), []);
});

test("an insecure session cookie is reported", () => {
  const problems = cookieProblems(parseSetCookie("sola.session_token=; Path=/app; Max-Age=0; SameSite=None"));
  assert.equal(problems.length, 5);
  assert.match(problems.join(" | "), /no __Secure- prefix.*missing Secure.*missing HttpOnly.*SameSite is not Lax.*Path is not \//);
});

const BASE = "https://frontend.example";

test("redirects to /login on SOLA's own origin pass, relative or absolute", () => {
  assert.equal(redirectsTo("/login", "/login", BASE), true);
  assert.equal(redirectsTo("https://frontend.example/login", "/login", BASE), true);
  assert.equal(redirectsTo("/login?next=%2Fstylist", "/login", BASE), true);
  assert.equal(redirectsTo("/stylist", "/login", BASE), false);
  assert.equal(redirectsTo(null, "/login", BASE), false);
});

test("redirects that leave SOLA's origin fail, even to a /login path", () => {
  assert.equal(redirectsTo("https://evil.example/login", "/login", BASE), false);
  assert.equal(redirectsTo("//evil.example/login", "/login", BASE), false); // protocol-relative
  assert.equal(redirectsTo("http://frontend.example/login", "/login", BASE), false); // http downgrade
  assert.equal(redirectsTo("https://frontend.example:8443/login", "/login", BASE), false); // other port
  assert.equal(redirectsTo("https://frontend.example.evil.example/login", "/login", BASE), false);
});

test("a deletion cookie must really expire: Max-Age=0 or a past Expires", () => {
  const now = Date.parse("2026-12-27T12:00:00Z");
  const c = (line) => cookieExpired(parseSetCookie(line), now);
  assert.equal(c("__Secure-sola.session_token=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax"), true);
  assert.equal(c("__Secure-sola.session_token=; Path=/; Max-Age=-1; Secure"), true);
  assert.equal(c("__Secure-sola.session_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure"), true);
  // not expired: no expiry at all (a session cookie), a future date, or a positive Max-Age
  assert.equal(c("__Secure-sola.session_token=; Path=/; Secure; HttpOnly; SameSite=Lax"), false);
  assert.equal(c("__Secure-sola.session_token=; Path=/; Expires=Fri, 01 Jan 2027 00:00:00 GMT; Secure"), false);
  assert.equal(c("__Secure-sola.session_token=; Path=/; Max-Age=604800; Secure"), false);
  // Max-Age wins over Expires, as in browsers
  assert.equal(c("__Secure-sola.session_token=; Max-Age=60; Expires=Thu, 01 Jan 1970 00:00:00 GMT"), false);
  assert.equal(c("__Secure-sola.session_token=; Max-Age=nonsense"), false);
});

test("backend isolation: only no connection or Railway's 'Application not found' proves it's private", () => {
  assert.equal(backendExposure({ error: new TypeError("fetch failed") }).private, true);
  const fallback = backendExposure({ status: 404, headers: new Headers({ "x-railway-fallback": "true" }), body: "" });
  assert.equal(fallback.private, true);
  const notFoundPage = backendExposure({ status: 404, headers: new Headers(), body: '{"message":"Application not found"}' });
  assert.equal(notFoundPage.private, true);
});

test("backend isolation: any other answer fails, including a 5xx", () => {
  for (const status of [500, 502, 503, 504]) {
    const v = backendExposure({ status, headers: new Headers(), body: "Bad Gateway" });
    assert.equal(v.private, false, `status ${status}`);
    assert.match(v.detail, /Railway/);
  }
  for (const status of [200, 401, 403]) assert.equal(backendExposure({ status, headers: new Headers(), body: "{}" }).private, false);
  // a plain 404 (for example the backend's own JSON 404) isn't proof either
  assert.equal(backendExposure({ status: 404, headers: new Headers(), body: '{"error":"Not found"}' }).private, false);
});

test("only https base URLs are accepted, trimmed to the origin", () => {
  assert.equal(baseUrl("https://frontend.example/some/path?x=1"), "https://frontend.example");
  assert.throws(() => baseUrl("http://frontend.example"), /https/);
  assert.throws(() => baseUrl("not a url"));
});

test("the public pages include the privacy page", () => {
  assert.deepEqual(PUBLIC_PAGES, ["/", "/login", "/signup", "/privacy", "/accessibility"]);
});

test("reads the robots meta tag in any attribute order", () => {
  assert.equal(robotsMeta('<head><meta name="robots" content="noindex, nofollow"/></head>'), "noindex, nofollow");
  assert.equal(robotsMeta("<meta content='index, follow' name='robots'>"), "index, follow");
  assert.equal(robotsMeta('<meta name="description" content="SOLA">'), null);
});

test("a site hidden from search engines passes the indexing check", () => {
  assert.deepEqual(indexingProblems("User-Agent: *\nDisallow: /\n", "noindex, nofollow"), []);
});

test("an indexable site fails the indexing check, with each reason", () => {
  const indexable = "User-Agent: *\nAllow: /\nDisallow: /stylist\n";
  assert.deepEqual(indexingProblems(indexable, "index, follow"), [
    "robots.txt doesn't say Disallow: /",
    "robots.txt has an Allow line",
    "the page isn't marked noindex",
    "the page isn't marked nofollow",
  ]);
  assert.deepEqual(indexingProblems("User-Agent: *\nDisallow: /\n", null), [
    "the page isn't marked noindex",
    "the page isn't marked nofollow",
  ]);
});
