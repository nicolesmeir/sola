import type { MetadataRoute } from "next";
import { WEB_APP_MANIFEST } from "@/lib/app/manifest";

export default function manifest(): MetadataRoute.Manifest {
  return WEB_APP_MANIFEST;
}
