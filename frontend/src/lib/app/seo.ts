import type { Metadata, MetadataRoute } from "next";

/**
 * Search-engine and link-preview settings.
 *
 * Not indexed by default, in every environment, production included (Nicole's decision for
 * the pilot, #87): every page says noindex, nofollow and robots.txt disallows everything.
 * Indexing is an explicit opt-in for after the pilot: production built with SEARCH_INDEXING=on
 * (a Railway variable, so no code change). It's set nowhere for now.
 * Railway sets RAILWAY_ENVIRONMENT_NAME and RAILWAY_PUBLIC_DOMAIN in every environment.
 * Link previews (metadataBase, og:url) don't depend on any of this.
 */
export const SITE_NAME = "SOLA";
export const SITE_TITLE = "SOLA — Smart Outfit & Look Assistant";
export const SITE_DESCRIPTION = "SOLA — your personal AI stylist, creating outfits from clothes you already own.";

/** Pages behind sign-in: never worth indexing, even in production. */
export const PRIVATE_PATHS = ["/stylist", "/wardrobe", "/style", "/onboarding", "/session"];

export type SeoEnv = { environment?: string; searchIndexing?: string };

/** The only value that turns indexing on. Anything else ("true", "1", "yes", empty) keeps it off. */
export const SEARCH_INDEXING_ON = "on";

/** Indexable only when both hold: the production environment and SEARCH_INDEXING=on. */
export function isIndexable(env: SeoEnv): boolean {
  return env.environment === "production" && env.searchIndexing?.trim().toLowerCase() === SEARCH_INDEXING_ON;
}

/** The site's public origin, for absolute link-preview URLs. */
export function siteUrl(publicDomain: string | undefined): URL {
  return publicDomain ? new URL(`https://${publicDomain}`) : new URL("http://localhost:3000");
}

export function siteMetadata(env: SeoEnv & { publicDomain?: string }): Metadata {
  const index = isIndexable(env);
  return {
    metadataBase: siteUrl(env.publicDomain),
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    applicationName: SITE_NAME,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: SITE_TITLE,
      description: SITE_DESCRIPTION,
      locale: "en_US",
      url: "/",
    },
    twitter: { card: "summary", title: SITE_TITLE, description: SITE_DESCRIPTION },
    robots: index ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export function robotsRules(env: SeoEnv): MetadataRoute.Robots {
  if (!isIndexable(env)) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS } };
}
