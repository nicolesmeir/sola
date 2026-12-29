import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { claimWarmUp, warmBackend } from "@/lib/api/warm";
import { SESSION_COOKIE_NAMES } from "@/lib/auth/cookies";

const APP_PREFIXES = ["/stylist", "/wardrobe", "/style", "/onboarding"];
const AUTH_PAGES = ["/", "/login", "/signup", "/forgot-password"];

/**
 * Optimistic auth redirects based on whether a session cookie is present. The real
 * check happens in the backend on every data request (server layouts call /api/me),
 * and an invalid cookie is cleared via /session/expired.
 * Onboarding-step routing happens in server layouts (it needs a backend read).
 */
export function proxy(request: NextRequest, event: NextFetchEvent) {
  // Cold starts: wake the private backend in the background while the student is still on
  // the welcome or login page (lib/api/warm.ts). Doesn't delay this response.
  if (claimWarmUp(Date.now())) event.waitUntil(warmBackend(process.env.BACKEND_URL ?? "http://localhost:4000"));

  const signedIn = SESSION_COOKIE_NAMES.some((name) => request.cookies.has(name));
  const { pathname } = request.nextUrl;

  if (!signedIn && APP_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (signedIn && AUTH_PAGES.includes(pathname)) {
    return NextResponse.redirect(new URL("/stylist", request.url)); // app layout forwards to onboarding if unfinished
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    // everything except static assets and API routes
    "/((?!_next/static|_next/image|api/|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp)$).*)",
  ],
};
