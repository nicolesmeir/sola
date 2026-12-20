import { NextResponse } from "next/server";
import { backendFetch, clearAuthCookies } from "@/lib/api/backend";

/**
 * A session cookie the backend no longer accepts (expired, signed out elsewhere, or
 * tampered with). The proxy only checks that the cookie exists, so without this the user
 * would bounce between /login and the app. The cookie is cleared only if the backend
 * confirms it's invalid, so a link to this URL can't sign anyone out.
 */
export async function GET(request: Request) {
  const res = await backendFetch("/api/me").catch(() => null);
  if (res?.ok) return NextResponse.redirect(new URL("/stylist", request.url));
  if (res?.status === 401) await clearAuthCookies();
  return NextResponse.redirect(new URL("/login", request.url));
}
