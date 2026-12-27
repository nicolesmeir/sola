// Unit tests for the smoke checks' pure helpers (no network). Run: node --test scripts/
import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, cookieProblems, missingSecurityHeaders, parseSetCookie, redirectsTo, SECURITY_HEADERS } from "./smoke.mjs";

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

test("redirects are matched by path, relative or absolute", () => {
  assert.equal(redirectsTo("/login", "/login"), true);
  assert.equal(redirectsTo("https://frontend.example/login", "/login"), true);
  assert.equal(redirectsTo("/login?next=%2Fstylist", "/login"), true);
  assert.equal(redirectsTo("/stylist", "/login"), false);
  assert.equal(redirectsTo(null, "/login"), false);
});

test("only https base URLs are accepted, trimmed to the origin", () => {
  assert.equal(baseUrl("https://frontend.example/some/path?x=1"), "https://frontend.example");
  assert.throws(() => baseUrl("http://frontend.example"), /https/);
  assert.throws(() => baseUrl("not a url"));
});
