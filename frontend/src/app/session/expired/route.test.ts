import { beforeEach, describe, expect, it, vi } from "vitest";

const backendFetch = vi.fn();
const clearAuthCookies = vi.fn();
vi.mock("@/lib/api/backend", () => ({ backendFetch, clearAuthCookies }));

const { GET } = await import("./route");

describe("GET /session/expired", () => {
  beforeEach(() => {
    backendFetch.mockReset();
    clearAuthCookies.mockReset();
  });

  it("clears an invalid cookie and sends the user to /login, with a relative redirect", async () => {
    backendFetch.mockResolvedValue(new Response(null, { status: 401 }));
    const res = await GET();
    expect(res.status).toBe(307);
    // Relative, so it never points at the container's internal host (e.g. localhost:8080 on Railway).
    expect(res.headers.get("location")).toBe("/login");
    expect(clearAuthCookies).toHaveBeenCalledOnce();
  });

  it("never signs out a valid session (no logout via a link)", async () => {
    backendFetch.mockResolvedValue(new Response("{}", { status: 200 }));
    const res = await GET();
    expect(res.headers.get("location")).toBe("/stylist");
    expect(clearAuthCookies).not.toHaveBeenCalled();
  });

  it("keeps the cookie if the backend is unreachable", async () => {
    backendFetch.mockRejectedValue(new Error("fetch failed"));
    const res = await GET();
    expect(res.headers.get("location")).toBe("/login");
    expect(clearAuthCookies).not.toHaveBeenCalled();
  });
});
