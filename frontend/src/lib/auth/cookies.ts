/**
 * Better Auth session cookies (backend `cookiePrefix: "sola"`). Over HTTPS Better Auth
 * adds the `__Secure-` prefix. Only these cookies are ever forwarded to the backend.
 */
export const SESSION_COOKIE_NAMES = ["sola.session_token", "__Secure-sola.session_token"] as const;

export function isAuthCookie(name: string) {
  return name.startsWith("sola.") || name.startsWith("__Secure-sola.");
}
