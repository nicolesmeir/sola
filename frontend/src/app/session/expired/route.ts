import { NextResponse } from "next/server";
import { backendFetch, clearAuthCookies } from "@/lib/api/backend";

/**
 * A session cookie the backend no longer accepts (expired, signed out elsewhere, or
 * tampered with). The proxy only checks that the cookie exists, so without this the user
 * would bounce between /login and the app. The cookie is cleared only if the backend
 * confirms it's invalid, so a link to this URL can't sign anyone out.
 *
 * Redirects are relative. Behind Railway's proxy, `request.url` is the container's
 * internal address (e.g. http://localhost:8080), so an absolute URL built from it would
 * send users to a dead host. A relative Location always stays on the public domain.
 */
function redirectTo(path: "/login" | "/stylist") {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}

export async function GET() {
  const res = await backendFetch("/api/me").catch(() => null);
  if (res?.ok) return redirectTo("/stylist");
  if (res?.status === 401) await clearAuthCookies();
  return redirectTo("/login");
}
