import type { MetadataRoute } from "next";

/**
 * Web app manifest: lets a student add SOLA to her phone's home screen, where it opens
 * full screen like an app (SOLA stays a responsive web app, not a native one).
 * Served by app/manifest.ts at /manifest.webmanifest. Colors match the Quiet Atelier tokens.
 */
export const WEB_APP_MANIFEST: MetadataRoute.Manifest = {
  name: "SOLA — Smart Outfit & Look Assistant",
  short_name: "SOLA",
  description: "Your personal AI stylist, creating outfits from clothes you already own.",
  start_url: "/stylist",
  scope: "/",
  display: "standalone",
  orientation: "portrait",
  background_color: "#fbf9f6",
  theme_color: "#fbf9f6",
  lang: "en",
  // Not "shopping": SOLA styles clothes students already own and never suggests buying (CLAUDE.md, out of scope).
  categories: ["lifestyle"],
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};
