import type { MetadataRoute } from "next";
import { robotsRules } from "@/lib/app/seo";

// Read at request time, so the dev and production builds each answer for their own environment.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return robotsRules({ environment: process.env.RAILWAY_ENVIRONMENT_NAME });
}
