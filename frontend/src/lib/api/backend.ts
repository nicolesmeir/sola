import "server-only";
import { cookies, headers } from "next/headers";
import { authCookieAttributes, authCookieDeletion, isAuthCookie, SESSION_COOKIE_NAMES } from "@/lib/auth/cookies";
import { parseSetCookie } from "./set-cookie";
import { whileWaking } from "./wake";

/**
 * Server-side client for the SOLA backend. The browser never calls the backend: Server
 * Components and Server Actions call it here, over Railway's private network in deployment.
 * Only SOLA's own session cookie is forwarded, never any other cookie.
 */
const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4000";

/** Must match the backend's CLIENT_IP_HEADER. */
const CLIENT_IP_HEADER = "x-sola-client-ip";
const IP = /^[0-9a-fA-F:.]{2,45}$/;

type Init = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Photo revalidation only: a photo ETag (`"<uuid>"`) the browser already has. */
  ifNoneMatch?: string;
};

const PHOTO_ETAG = /^"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"$/;

export async function backendFetch(path: string, { method = "GET", body, ifNoneMatch }: Init = {}): Promise<Response> {
  const [jar, incoming] = await Promise.all([cookies(), headers()]);
  const out = new Headers({ accept: "application/json" });

  const session = jar
    .getAll()
    .filter((c) => isAuthCookie(c.name))
    .map((c) => `${c.name}=${encodeURIComponent(c.value)}`)
    .join("; ");
  if (session) out.set("cookie", session);

  // The backend only accepts state changes carrying the frontend's own origin. For Server
  // Actions, Next has already checked the browser's Origin against this host.
  const origin = incoming.get("origin") ?? hostOrigin(incoming);
  if (origin) out.set("origin", origin);

  const ip = clientIp(incoming);
  if (ip) out.set(CLIENT_IP_HEADER, ip);
  if (ifNoneMatch && PHOTO_ETAG.test(ifNoneMatch)) out.set("if-none-match", ifNoneMatch);

  // FormData (photo uploads) sets its own multipart content type; everything else is JSON.
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) out.set("content-type", "application/json");

  // Retries only while a sleeping backend is still starting (request never sent).
  return whileWaking(() => fetch(`${BACKEND_URL}${path}`, {
    method,
    headers: out,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    cache: "no-store",
    redirect: "manual",
  }));
}

/** Copies the backend's auth cookies onto the response to the browser (Server Actions only). */
export async function relayAuthCookies(res: Response) {
  const jar = await cookies();
  for (const header of res.headers.getSetCookie()) {
    const c = parseSetCookie(header);
    if (!c || !isAuthCookie(c.name)) continue;
    const { name, value, ...options } = c;
    if (!value || options.maxAge === 0) jar.set(name, "", authCookieDeletion(name));
    else {
      const base = authCookieAttributes(name);
      jar.set(name, value, { ...options, ...base, sameSite: options.sameSite ?? base.sameSite, secure: base.secure || options.secure });
    }
  }
}

/**
 * Removes SOLA's session cookies from the browser (Server Actions and Route Handlers only).
 * Uses explicit deletions with matching attributes (Secure for `__Secure-` names), because
 * a plain `delete()` sends no Secure flag and browsers then keep `__Secure-` cookies.
 */
export async function clearAuthCookies() {
  const jar = await cookies();
  const names = new Set<string>(SESSION_COOKIE_NAMES);
  for (const c of jar.getAll()) if (isAuthCookie(c.name)) names.add(c.name);
  for (const name of names) jar.set(name, "", authCookieDeletion(name));
}

function hostOrigin(h: Headers) {
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto.split(",")[0].trim()}://${host.split(",")[0].trim()}`;
}

/** The visitor's IP as set by the hosting proxy: one address, or nothing. */
function clientIp(h: Headers) {
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "").trim();
  return IP.test(ip) ? ip : null;
}
