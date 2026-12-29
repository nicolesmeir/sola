import type { Metadata, MetadataRoute } from "next";

/**
 * Search-engine and link-preview settings. Only the released production site may be
 * indexed; the dev site (pilot testing, test accounts) and local runs are hidden.
 * Railway sets RAILWAY_ENVIRONMENT_NAME and RAILWAY_PUBLIC_DOMAIN in every environment.
 */
export const SITE_NAME = "SOLA";
export const SITE_TITLE = "SOLA — Smart Outfit & Look Assistant";
export const SITE_DESCRIPTION = "SOLA — your personal AI stylist, creating outfits from clothes you already own.";

/** Pages behind sign-in: never worth indexing, even in production. */
export const PRIVATE_PATHS = ["/stylist", "/wardrobe", "/style", "/onboarding", "/session"];

export function isIndexable(environment: string | undefined): boolean {
  return environment === "production";
}

/** The site's public origin, for absolute link-preview URLs. */
export function siteUrl(publicDomain: string | undefined): URL {
  return publicDomain ? new URL(`https://${publicDomain}`) : new URL("http://localhost:3000");
}

export function siteMetadata(env: { environment?: string; publicDomain?: string }): Metadata {
  const index = isIndexable(env.environment);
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

export function robotsRules(env: { environment?: string }): MetadataRoute.Robots {
  if (!isIndexable(env.environment)) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS } };
}
