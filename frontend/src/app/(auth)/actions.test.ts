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

const { logOut } = await import("./actions");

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
