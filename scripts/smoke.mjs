#!/usr/bin/env node
/**
 * Production smoke checks: read-only checks against a deployed SOLA frontend.
 * Safe for `production`: only GET requests, no accounts, no uploads, no AI calls (and so no
 * AI cost). Used for both sites: dev and https://sola-outfits.up.railway.app.
 *
 *   node scripts/smoke.mjs https://frontend-dev-34b96cab.up.railway.app
 *   SMOKE_URL=https://… npm run smoke
 *
 * Optional: SMOKE_BACKEND_URLS="https://a.example,https://b.example" checks that none of
 * those addresses reaches the backend (it must have no public domain). This only catches
 * mistakes: checking in Railway that the backend has no public domain and no TCP proxy stays
 * mandatory (docs/DEPLOYMENT.md). See docs/SMOKE_CHECKS.md.
 * Exit code 0 = all checks passed, 1 = at least one failed.
 */
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

/** Same headers e2e/security-headers.spec.ts expects (frontend/security-headers.ts). */
export const SECURITY_HEADERS = {
  "x-frame-options": /^DENY$/,
  "content-security-policy": /frame-ancestors 'none'/,
  "x-content-type-options": /^nosniff$/,
  "referrer-policy": /^strict-origin-when-cross-origin$/,
  "strict-transport-security": /max-age=\d{7,}/,
  "permissions-policy": /camera=\(\)/,
  "cross-origin-opener-policy": /^same-origin$/,
};

export const PUBLIC_PAGES = ["/", "/login", "/signup", "/privacy", "/accessibility"];
export const SESSION_COOKIE = "__Secure-sola.session_token";

/** Returns the names of security headers that are missing or wrong (headers: a Headers-like `get`). */
export function missingSecurityHeaders(headers) {
  return Object.entries(SECURITY_HEADERS)
    .filter(([name, pattern]) => !pattern.test(headers.get(name) ?? ""))
    .map(([name]) => name);
}

/** Parses one Set-Cookie line into { name, value, attrs } (attribute names lower-cased). */
export function parseSetCookie(line) {
  const [pair, ...parts] = line.split(";").map((p) => p.trim());
  const eq = pair.indexOf("=");
  const attrs = {};
  for (const p of parts) {
    const i = p.indexOf("=");
    const key = (i === -1 ? p : p.slice(0, i)).toLowerCase();
    attrs[key] = i === -1 ? true : p.slice(i + 1);
  }
  return { name: pair.slice(0, eq), value: pair.slice(eq + 1), attrs };
}

/** Problems with how an auth cookie is set (or deleted): must be Secure, HttpOnly, SameSite=Lax, Path=/. */
export function cookieProblems(cookie) {
  const problems = [];
  if (!cookie.name.startsWith("__Secure-")) problems.push("no __Secure- prefix (is the site served over https?)");
  if (cookie.attrs.secure !== true) problems.push("missing Secure");
  if (cookie.attrs.httponly !== true) problems.push("missing HttpOnly");
  if (String(cookie.attrs.samesite ?? "").toLowerCase() !== "lax") problems.push("SameSite is not Lax");
  if (cookie.attrs.path !== "/") problems.push("Path is not /");
  return problems;
}

/**
 * True when a redirect's Location points at `path` on SOLA's own origin. A relative Location
 * resolves against `base`; an absolute one must have exactly that origin (no open redirect,
 * no other host, no http downgrade).
 */
export function redirectsTo(location, path, base) {
  if (!location) return false;
  try {
    const url = new URL(location, base);
    return url.origin === new URL(base).origin && url.pathname === path;
  } catch {
    return false;
  }
}

/**
 * True only when a Set-Cookie line actually expires the cookie: Max-Age=0 (or negative), or an
 * Expires date in the past. Max-Age wins over Expires, as in browsers.
 */
export function cookieExpired(cookie, now = Date.now()) {
  if (cookie.attrs["max-age"] !== undefined) {
    const age = Number(cookie.attrs["max-age"]);
    return Number.isFinite(age) && age <= 0;
  }
  if (typeof cookie.attrs.expires === "string") {
    const at = Date.parse(cookie.attrs.expires);
    return Number.isFinite(at) && at < now;
  }
  return false;
}

/**
 * Reads the answer of an address that must NOT reach the backend. Only a failed connection
 * (no DNS, refused, timeout) or Railway's own "Application not found" page proves nothing is
 * served there. Any other answer, including a 5xx, fails: it may be the backend itself (for
 * example erroring or waking up), so someone has to look in Railway.
 * `answer` is { error } or { status, headers, body }.
 */
export function backendExposure(answer) {
  if (answer.error) return { private: true, detail: "unreachable (no connection)" };
  const railwayFallback =
    (answer.headers?.get?.("x-railway-fallback") ?? "") === "true" || /application not found/i.test(answer.body ?? "");
  if (answer.status === 404 && railwayFallback) return { private: true, detail: "404 Application not found (Railway edge, no service)" };
  return {
    private: false,
    detail: `answered with ${answer.status}: something may be served there. Check in Railway that the backend has no public domain or TCP proxy`,
  };
}

/** The content of the page's <meta name="robots">, or null if there's none. */
export function robotsMeta(html) {
  const tag = html.match(/<meta\b[^>]*\bname=["']robots["'][^>]*>/i)?.[0];
  return tag?.match(/\bcontent=["']([^"']*)["']/i)?.[1] ?? null;
}

/**
 * Problems with keeping the site out of search engines during the pilot (#87): robots.txt must
 * disallow everything with no Allow line, and pages must say noindex, nofollow.
 */
export function indexingProblems(robotsTxt, metaContent) {
  const problems = [];
  if (!/^\s*Disallow:\s*\/\s*$/im.test(robotsTxt)) problems.push("robots.txt doesn't say Disallow: /");
  if (/^\s*Allow:/im.test(robotsTxt)) problems.push("robots.txt has an Allow line");
  const meta = (metaContent ?? "").toLowerCase();
  if (!meta.includes("noindex")) problems.push("the page isn't marked noindex");
  if (!meta.includes("nofollow")) problems.push("the page isn't marked nofollow");
  return problems;
}

/** Normalises the base URL and refuses anything but https (BETTER_AUTH_URL must be https). */
export function baseUrl(input) {
  const url = new URL(input);
  if (url.protocol !== "https:") throw new Error(`Use the https:// URL, not ${url.protocol}//`);
  return url.origin;
}

async function get(url, init = {}, timeoutMs = 30_000) {
  return fetch(url, { redirect: "manual", ...init, signal: AbortSignal.timeout(timeoutMs) });
}

/** Railway services sleep when idle: wake the frontend (and through it the backend) first. */
async function wake(base) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await get(`${base}/login`, {}, 60_000);
      if (res.status < 500) return;
    } catch {
      /* still waking up */
    }
    await new Promise((r) => setTimeout(r, 5_000));
  }
}

export async function runChecks(base, { backendUrls = [] } = {}) {
  const results = [];
  const check = async (name, fn) => {
    try {
      const detail = await fn();
      results.push({ name, ok: true, detail: detail ?? "" });
    } catch (err) {
      results.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  };
  const fail = (msg) => {
    throw new Error(msg);
  };

  await wake(base);

  for (const path of PUBLIC_PAGES) {
    await check(`Public page ${path} loads with security headers`, async () => {
      const res = await get(`${base}${path}`);
      if (res.status !== 200) fail(`status ${res.status}`);
      const html = await res.text();
      if (!html.includes("SOLA")) fail("page doesn't mention SOLA");
      const missing = missingSecurityHeaders(res.headers);
      if (missing.length) fail(`missing or wrong: ${missing.join(", ")}`);
      return "200, all 7 security headers";
    });
  }

  await check("Hidden from search engines during the pilot", async () => {
    const robots = await get(`${base}/robots.txt`);
    if (robots.status !== 200) fail(`robots.txt: status ${robots.status}`);
    const home = await get(`${base}/`);
    const problems = indexingProblems(await robots.text(), robotsMeta(await home.text()));
    if (problems.length) fail(`${problems.join(", ")} (SEARCH_INDEXING must stay unset during the pilot)`);
    return "robots.txt Disallow: /, pages noindex, nofollow";
  });

  await check("Unknown URL shows SOLA's 404 page", async () => {
    const res = await get(`${base}/smoke-check-${randomBytes(4).toString("hex")}`);
    if (res.status !== 404) fail(`status ${res.status}, expected 404`);
    if (!(await res.text()).includes("This piece isn")) fail("not SOLA's 404 page");
    const missing = missingSecurityHeaders(res.headers);
    if (missing.length) fail(`missing or wrong headers: ${missing.join(", ")}`);
    return "404 with SOLA's page and headers";
  });

  await check("Signed-out visitors are sent to log in", async () => {
    const res = await get(`${base}/stylist`);
    if (res.status < 300 || res.status >= 400) fail(`status ${res.status}, expected a redirect`);
    if (!redirectsTo(res.headers.get("location"), "/login", base)) fail(`redirects to ${res.headers.get("location")}, expected /login on ${base}`);
    return `${res.status} → /login (same origin)`;
  });

  await check("Invalid session cookie is cleared with secure attributes", async () => {
    const res = await get(`${base}/session/expired`, { headers: { cookie: `${SESSION_COOKIE}=smoke-check-invalid` } });
    if (!redirectsTo(res.headers.get("location"), "/login", base)) fail(`redirects to ${res.headers.get("location")}, expected /login on ${base}`);
    const cookies = res.headers.getSetCookie().map(parseSetCookie);
    const session = cookies.find((c) => c.name === SESSION_COOKIE);
    if (!session) fail("the frontend didn't clear the session cookie (is the backend reachable from the frontend?)");
    if (session.value !== "") fail("deletion cookie has a value");
    if (!cookieExpired(session)) fail("the cookie isn't expired (needs Max-Age=0 or a past Expires date)");
    const problems = cookieProblems(session);
    if (problems.length) fail(problems.join(", "));
    return "expired (Max-Age=0 / past Expires), __Secure-, Secure, HttpOnly, SameSite=Lax, Path=/";
  });

  await check("Backend API isn't exposed through the frontend", async () => {
    for (const path of ["/api/me", "/api/auth/get-session", "/health"]) {
      const res = await get(`${base}${path}`);
      await res.body?.cancel();
      const json = (res.headers.get("content-type") ?? "").includes("application/json");
      if (res.status < 400 && json) fail(`${path} answered with backend JSON (${res.status})`);
    }
    return "/api/me, /api/auth/get-session, /health: not served";
  });

  for (const url of backendUrls) {
    await check(`Backend has no public address: ${url}`, async () => {
      let answer;
      try {
        const res = await get(url, {}, 15_000);
        answer = { status: res.status, headers: res.headers, body: (await res.text()).slice(0, 2000) };
      } catch (err) {
        answer = { error: err };
      }
      const verdict = backendExposure(answer);
      if (!verdict.private) fail(verdict.detail);
      return verdict.detail;
    });
  }

  return results;
}

async function main() {
  const input = process.argv[2] ?? process.env.SMOKE_URL;
  if (!input) {
    console.error("Usage: node scripts/smoke.mjs https://<frontend-url>   (or set SMOKE_URL)");
    process.exit(2);
  }
  const base = baseUrl(input);
  const backendUrls = (process.env.SMOKE_BACKEND_URLS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  console.log(`SOLA smoke checks against ${base}\n`);
  const results = await runChecks(base, { backendUrls });
  for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed.`);
  console.log("Still required by hand: in Railway, the backend service has no public domain and no TCP proxy (docs/DEPLOYMENT.md).");
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
