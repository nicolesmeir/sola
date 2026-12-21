import { describe, expect, it } from "vitest";
import { isAuthCookie } from "@/lib/auth/cookies";
import { parseSetCookie } from "./set-cookie";

describe("parseSetCookie", () => {
  it("parses a Better Auth session cookie", () => {
    const c = parseSetCookie("sola.session_token=abc.def%2Bg%3D; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax");
    expect(c).toEqual({
      name: "sola.session_token",
      value: "abc.def+g=",
      maxAge: 604800,
      path: "/",
      httpOnly: true,
      sameSite: "lax",
    });
  });

  it("keeps Secure and the __Secure- prefix", () => {
    const c = parseSetCookie("__Secure-sola.session_token=x; Path=/; Secure; HttpOnly; SameSite=Lax");
    expect(c).toMatchObject({ name: "__Secure-sola.session_token", secure: true, httpOnly: true });
  });

  it("reads a clearing cookie (sign-out)", () => {
    expect(parseSetCookie("sola.session_token=; Max-Age=0; Path=/")).toMatchObject({ value: "", maxAge: 0 });
  });

  it("drops Domain so cookies stay on the frontend host", () => {
    expect(parseSetCookie("sola.session_token=x; Domain=evil.example; Path=/")).not.toHaveProperty("domain");
  });

  it("rejects malformed headers", () => {
    expect(parseSetCookie("no-equals-sign")).toBeNull();
    expect(parseSetCookie("=value")).toBeNull();
    expect(parseSetCookie("bad name=value")).toBeNull();
    expect(parseSetCookie("sola.session_token=%E0%A4%A")).toBeNull();
  });
});

describe("isAuthCookie", () => {
  it("only matches SOLA auth cookies", () => {
    expect(isAuthCookie("sola.session_token")).toBe(true);
    expect(isAuthCookie("__Secure-sola.session_token")).toBe(true);
    expect(isAuthCookie("_ga")).toBe(false);
    expect(isAuthCookie("solar")).toBe(false);
  });
});

describe("authCookieDeletion", () => {
  it("marks __Secure- deletions Secure and keeps the original attributes", async () => {
    const { authCookieDeletion } = await import("@/lib/auth/cookies");
    expect(authCookieDeletion("__Secure-sola.session_token")).toMatchObject({ secure: true, path: "/", httpOnly: true, sameSite: "lax", maxAge: 0 });
    expect(authCookieDeletion("sola.session_token")).toMatchObject({ secure: false, path: "/", maxAge: 0 });
  });
});
