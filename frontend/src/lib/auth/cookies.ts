/**
 * Better Auth session cookies (backend `cookiePrefix: "sola"`). Over HTTPS Better Auth
 * adds the `__Secure-` prefix. Only these cookies are ever forwarded to the backend.
 */
export const SESSION_COOKIE_NAMES = ["sola.session_token", "__Secure-sola.session_token"] as const;

export function isAuthCookie(name: string) {
  return name.startsWith("sola.") || name.startsWith("__Secure-sola.");
}

/**
 * Attributes for deleting (or setting) an auth cookie. Browsers ignore any Set-Cookie for a
 * `__Secure-` cookie that lacks `Secure`, including a deletion, which is how an invalid
 * cookie used to survive /session/expired and logout over HTTPS. Deletions must also
 * match the original Path. Pass these to `cookies().set(name, "", ...)`.
 */
export function authCookieAttributes(name: string) {
  return {
    path: "/",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: name.startsWith("__Secure-") || name.startsWith("__Host-"),
  };
}

/** Same attributes as the original cookie, plus an immediate expiry. */
export function authCookieDeletion(name: string) {
  return { ...authCookieAttributes(name), maxAge: 0, expires: new Date(0) };
}
