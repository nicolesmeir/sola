import { describe, expect, it } from "vitest";
import { authCookieAttributes, authCookieDeletion, isAuthCookie, SESSION_COOKIE_NAMES } from "./cookies";

describe("SESSION_COOKIE_NAMES", () => {
  it("lists the HTTP and HTTPS names of the Better Auth session cookie", () => {
    expect([...SESSION_COOKIE_NAMES]).toEqual(["sola.session_token", "__Secure-sola.session_token"]);
  });

  it("are all recognised as auth cookies", () => {
    for (const name of SESSION_COOKIE_NAMES) expect(isAuthCookie(name)).toBe(true);
  });
});

describe("isAuthCookie", () => {
  it("matches any Better Auth cookie under the sola prefix, not only the session token", () => {
    expect(isAuthCookie("sola.session_data")).toBe(true);
    expect(isAuthCookie("__Secure-sola.dont_remember")).toBe(true);
  });

  it("needs the dot after the prefix", () => {
    expect(isAuthCookie("sola")).toBe(false);
    expect(isAuthCookie("sola_session_token")).toBe(false);
    expect(isAuthCookie("__Secure-sola")).toBe(false);
  });

  it("only matches the prefix at the start of the name", () => {
    expect(isAuthCookie("x-sola.session_token")).toBe(false);
    expect(isAuthCookie("__Host-sola.session_token")).toBe(false);
    expect(isAuthCookie(" sola.session_token")).toBe(false);
  });

  it("is case-sensitive, like cookie names", () => {
    expect(isAuthCookie("SOLA.session_token")).toBe(false);
    expect(isAuthCookie("__secure-sola.session_token")).toBe(false);
  });

  it("ignores unrelated and empty cookie names", () => {
    expect(isAuthCookie("")).toBe(false);
    expect(isAuthCookie("better-auth.session_token")).toBe(false);
  });
});

describe("authCookieAttributes", () => {
  it("gives a plain cookie site-wide, HttpOnly, SameSite=Lax attributes without Secure", () => {
    expect(authCookieAttributes("sola.session_token")).toEqual({
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: false,
    });
  });

  it("marks __Secure- cookies Secure, or browsers ignore the Set-Cookie", () => {
    expect(authCookieAttributes("__Secure-sola.session_token")).toEqual({
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: true,
    });
  });

  it("marks __Host- cookies Secure too", () => {
    expect(authCookieAttributes("__Host-sola.session_token").secure).toBe(true);
  });

  it("only treats the exact, case-sensitive prefix as secure", () => {
    expect(authCookieAttributes("__secure-sola.session_token").secure).toBe(false);
    expect(authCookieAttributes("x__Secure-sola.session_token").secure).toBe(false);
  });

  it("never sets a Domain, so cookies stay on the frontend host", () => {
    expect(authCookieAttributes("__Secure-sola.session_token")).not.toHaveProperty("domain");
  });

  it("returns a fresh object each call, so callers can't change shared attributes", () => {
    const a = authCookieAttributes("sola.session_token");
    a.path = "/changed";
    expect(authCookieAttributes("sola.session_token").path).toBe("/");
  });
});

describe("authCookieDeletion", () => {
  it.each(SESSION_COOKIE_NAMES)("keeps every attribute of %s and expires it at once", (name) => {
    expect(authCookieDeletion(name)).toEqual({ ...authCookieAttributes(name), maxAge: 0, expires: new Date(0) });
  });

  it("expires the cookie at the Unix epoch", () => {
    expect(authCookieDeletion("sola.session_token").expires.getTime()).toBe(0);
  });

  it("keeps Secure on __Secure- deletions, so the browser actually removes the cookie", () => {
    expect(authCookieDeletion("__Secure-sola.session_token")).toMatchObject({ secure: true, path: "/" });
  });

  it("returns a new expiry date each call", () => {
    const first = authCookieDeletion("sola.session_token");
    first.expires.setTime(1);
    expect(authCookieDeletion("sola.session_token").expires.getTime()).toBe(0);
  });
});
