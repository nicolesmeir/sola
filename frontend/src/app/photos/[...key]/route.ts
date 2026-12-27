import { backendFetch } from "@/lib/api/backend";
import { photoKeyFrom } from "@/lib/photos/key";

/**
 * A student's private photo, served from SOLA's own address (user decision 2026-12-27):
 * some networks block the storage domain, but never SOLA itself. The backend checks the
 * session and that the photo is hers; only a well-formed photo key is forwarded. Errors
 * are a plain 404, so other students' photos can't be probed.
 */
export async function GET(req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = photoKeyFrom((await params).key);
  const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  if (!key) return notFound();
  const ifNoneMatch = req.headers.get("if-none-match") ?? undefined;
  const res = await backendFetch(`/api/photos/${key}`, { ifNoneMatch }).catch(() => null);
  if (!res) return notFound();
  // Every reuse of a cached photo is checked by the backend first (session + owner).
  const caching = {
    "cache-control": "private, no-cache",
    vary: "Cookie",
    "x-content-type-options": "nosniff",
    ...(res.headers.get("etag") ? { etag: res.headers.get("etag")! } : {}),
  };
  if (res.status === 304) return new Response(null, { status: 304, headers: caching });
  if (!res.ok || res.headers.get("content-type") !== "image/jpeg") return notFound();
  return new Response(res.body, {
    headers: {
      "content-type": "image/jpeg",
      ...(res.headers.get("content-length") ? { "content-length": res.headers.get("content-length")! } : {}),
      ...caching,
    },
  });
}
