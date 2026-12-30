import { describe, expect, it } from "vitest";
import { isIndexable, PRIVATE_PATHS, robotsRules, siteMetadata, siteUrl } from "./seo";

const HIDDEN = { index: false, follow: false };

describe("isIndexable (not indexed during the pilot, #87)", () => {
  it("keeps production out of search engines when SEARCH_INDEXING isn't set", () => {
    expect(isIndexable({ environment: "production" })).toBe(false);
    expect(isIndexable({ environment: "production", searchIndexing: "" })).toBe(false);
  });

  it("indexes production only with SEARCH_INDEXING=on", () => {
    expect(isIndexable({ environment: "production", searchIndexing: "on" })).toBe(true);
    expect(isIndexable({ environment: "production", searchIndexing: " ON " })).toBe(true);
  });

  it("ignores any other value", () => {
    for (const value of ["off", "true", "1", "yes", "onn", "o n"]) {
      expect(isIndexable({ environment: "production", searchIndexing: value })).toBe(false);
    }
  });

  it("never indexes dev or an unknown environment, even with SEARCH_INDEXING=on", () => {
    for (const environment of ["dev", "staging", "Production", "", undefined]) {
      expect(isIndexable({ environment })).toBe(false);
      expect(isIndexable({ environment, searchIndexing: "on" })).toBe(false);
    }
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
  it("says noindex, nofollow everywhere by default, production included", () => {
    expect(siteMetadata({ environment: "dev" }).robots).toEqual(HIDDEN);
    expect(siteMetadata({}).robots).toEqual(HIDDEN);
    expect(siteMetadata({ environment: "production" }).robots).toEqual(HIDDEN);
  });

  it("lets production be indexed only after the opt-in", () => {
    expect(siteMetadata({ environment: "production", searchIndexing: "on" }).robots).toEqual({ index: true, follow: true });
  });

  it("keeps link previews the same whether indexed or not", () => {
    const hidden = siteMetadata({ environment: "production", publicDomain: "sola.example.app" });
    const indexed = siteMetadata({ environment: "production", searchIndexing: "on", publicDomain: "sola.example.app" });
    expect(String(hidden.metadataBase)).toBe("https://sola.example.app/");
    expect(hidden.openGraph).toEqual(indexed.openGraph);
    expect(hidden.openGraph?.url).toBe("/");
    expect(hidden.openGraph?.title).toBe("SOLA — Smart Outfit & Look Assistant");
    expect(hidden.openGraph?.description).toMatch(/clothes you already own/);
  });
});

describe("robotsRules", () => {
  it("disallows everything by default, production included", () => {
    for (const env of [{ environment: "dev" }, {}, { environment: "production" }]) {
      expect(robotsRules(env).rules).toEqual({ userAgent: "*", disallow: "/" });
    }
  });

  it("after the opt-in, keeps signed-in pages out of the index in production", () => {
    expect(robotsRules({ environment: "production", searchIndexing: "on" }).rules).toEqual({
      userAgent: "*",
      allow: "/",
      disallow: PRIVATE_PATHS,
    });
  });
});
