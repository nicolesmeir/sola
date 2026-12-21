/** Logout: ends the session on the server and always removes the cookie from the browser. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const backendFetch = vi.fn();
const clearAuthCookies = vi.fn();
const relayAuthCookies = vi.fn();
vi.mock("@/lib/api/backend", () => ({ backendFetch, clearAuthCookies, relayAuthCookies }));
const redirect = vi.fn((to: string) => {
  throw Object.assign(new Error("NEXT_REDIRECT"), { to });
});
vi.mock("next/navigation", () => ({ redirect }));

const { logIn, logOut, signUp } = await import("./actions");

beforeEach(() => {
  backendFetch.mockReset();
  clearAuthCookies.mockReset();
  redirect.mockClear();
});

describe("logOut", () => {
  it("signs out on the backend, clears the cookie, and goes home", async () => {
    backendFetch.mockResolvedValue(new Response("{}", { status: 200 }));
    await expect(logOut()).rejects.toMatchObject({ to: "/" });
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/sign-out", { method: "POST", body: {} });
    expect(clearAuthCookies).toHaveBeenCalledOnce();
  });

  it("still clears the cookie if the backend is unreachable", async () => {
    backendFetch.mockRejectedValue(new Error("fetch failed"));
    await expect(logOut()).rejects.toMatchObject({ to: "/" });
    expect(clearAuthCookies).toHaveBeenCalledOnce();
  });
});

describe("failed attempts keep the typed email (never the password)", () => {
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return f;
  };

  it("log in: wrong password", async () => {
    backendFetch.mockResolvedValue(new Response(JSON.stringify({ code: "INVALID_EMAIL_OR_PASSWORD" }), { status: 401 }));
    const state = await logIn(undefined, form({ email: "maya@example.test", password: "wrong-password-1" }));
    expect(state).toEqual({ error: "That email and password don't match.", values: { email: "maya@example.test" } });
    expect(JSON.stringify(state)).not.toContain("wrong-password-1");
  });

  it("log in: validation error", async () => {
    const state = await logIn(undefined, form({ email: "maya@example.test", password: "short" }));
    expect(state?.values).toEqual({ email: "maya@example.test" });
    expect(JSON.stringify(state)).not.toContain("short\"");
  });

  it("sign up: keeps first name and email", async () => {
    backendFetch.mockResolvedValue(new Response(JSON.stringify({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" }), { status: 422 }));
    const state = await signUp(undefined, form({ name: "Maya", email: "maya@example.test", password: "correct-horse-1" }));
    expect(state?.values).toEqual({ name: "Maya", email: "maya@example.test" });
    expect(JSON.stringify(state)).not.toContain("correct-horse-1");
  });
});
