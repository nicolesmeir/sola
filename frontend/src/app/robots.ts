import type { MetadataRoute } from "next";
import { robotsRules } from "@/lib/app/seo";

// Built per Railway environment (dev and production each run their own build), so the
// variables read here at build time are the right ones for that site. Disallow: / unless
// production is built with SEARCH_INDEXING=on (see lib/app/seo.ts).
export default function robots(): MetadataRoute.Robots {
  return robotsRules({
    environment: process.env.RAILWAY_ENVIRONMENT_NAME,
    searchIndexing: process.env.SEARCH_INDEXING,
  });
}
