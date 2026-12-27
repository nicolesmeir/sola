import type { MetadataRoute } from "next";
import { robotsRules } from "@/lib/app/seo";

// Built per Railway environment (dev and production each run their own build), so the
// environment name read here at build time is the right one for that site.
export default function robots(): MetadataRoute.Robots {
  return robotsRules({ environment: process.env.RAILWAY_ENVIRONMENT_NAME });
}
