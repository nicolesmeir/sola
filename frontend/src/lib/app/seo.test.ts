import { describe, expect, it } from "vitest";
import { isIndexable, PRIVATE_PATHS, robotsRules, siteMetadata, siteUrl } from "./seo";

describe("isIndexable", () => {
  it("indexes only the production environment", () => {
    expect(isIndexable("production")).toBe(true);
    expect(isIndexable("dev")).toBe(false);
    expect(isIndexable(undefined)).toBe(false);
  });
});

describe("siteUrl", () => {
  it("uses the Railway public domain over HTTPS", () => {
    expect(siteUrl("frontend-dev-34b96cab.up.railway.app").href).toBe("https://frontend-dev-34b96cab.up.railway.app/");
  });

  it("falls back to localhost for local runs", () => {
    expect(siteUrl(undefined).origin).toBe("http://localhost:3000");
  });
});

describe("siteMetadata", () => {
  it("hides the dev site and local runs from search engines", () => {
    expect(siteMetadata({ environment: "dev" }).robots).toEqual({ index: false, follow: false });
    expect(siteMetadata({}).robots).toEqual({ index: false, follow: false });
  });

  it("lets production be indexed", () => {
    expect(siteMetadata({ environment: "production" }).robots).toEqual({ index: true, follow: true });
  });

  it("gives link previews a title and description", () => {
    const m = siteMetadata({});
    expect(m.openGraph?.title).toBe("SOLA — Smart Outfit & Look Assistant");
    expect(m.openGraph?.description).toMatch(/clothes you already own/);
  });
});

describe("robotsRules", () => {
  it("disallows everything outside production", () => {
    expect(robotsRules({ environment: "dev" }).rules).toEqual({ userAgent: "*", disallow: "/" });
  });

  it("keeps signed-in pages out of the index in production", () => {
    expect(robotsRules({ environment: "production" }).rules).toEqual({ userAgent: "*", allow: "/", disallow: PRIVATE_PATHS });
  });
});
