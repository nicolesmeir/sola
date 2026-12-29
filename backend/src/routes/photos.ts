/**
 * Photos through SOLA's own address (user decision 2026-12-27). Mounted behind
 * requireTrustedOrigin + requireUser: the student must be signed in, and only her own
 * photos are served (the key must be in her own folder: `{kind}/{her user id}/{uuid}.jpg`).
 * Anything else is a 404, so other students' keys can't even be probed. The bucket stays
 * private; its address and credentials never reach the browser.
 */
import { Hono } from "hono";
import { safeErrorSummary } from "../log.js";
import { isOwnPhotoKey, type PhotoKind, type PhotoStorage } from "../storage/photos.js";

type Env = { Variables: { user: { id: string; name: string; email: string } } };

const KINDS: readonly PhotoKind[] = ["wardrobe", "inspiration"];

export function photoRoutes({ storage }: { storage: PhotoStorage }) {
  const app = new Hono<Env>();

  app.get("/api/photos/:kind/:owner/:file", async (c) => {
    const { kind, owner, file } = c.req.param();
    const key = `${kind}/${owner}/${file}`;
    if (!KINDS.includes(kind as PhotoKind) || !isOwnPhotoKey(kind as PhotoKind, c.get("user").id, key)) {
      return c.json({ error: "Photo not found" }, 404);
    }
    // A key never changes content (each upload gets a new uuid), so its uuid is the ETag.
    // The browser may keep the photo but must ask first every time ("no-cache"): only the
    // signed-in owner gets 304/200, so after logging out or switching accounts on the same
    // device a cached photo is never shown to someone else.
    const etag = `"${file.replace(/\.jpg$/, "")}"`;
    const caching = { etag, "cache-control": "private, no-cache", vary: "Cookie", "x-content-type-options": "nosniff" };
    if (c.req.header("if-none-match") === etag) return new Response(null, { status: 304, headers: caching });
    let jpeg: Buffer;
    try {
      jpeg = await storage.get(key);
    } catch (err) {
      console.error(`[storage] photo read failed: ${safeErrorSummary(err)}`);
      return c.json({ error: "Photo not found" }, 404);
    }
    return new Response(new Uint8Array(jpeg), {
      headers: {
        "content-type": "image/jpeg",
        "content-length": String(jpeg.length),
        ...caching,
      },
    });
  });

  return app;
}
