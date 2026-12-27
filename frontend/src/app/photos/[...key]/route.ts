import { backendFetch } from "@/lib/api/backend";
import { photoKeyFrom } from "@/lib/photos/key";

/**
 * A student's private photo, served from SOLA's own address (user decision 2026-12-27):
 * some networks block the storage domain, but never SOLA itself. The backend checks the
 * session and that the photo is hers; only a well-formed photo key is forwarded. Errors
 * are a plain 404, so other students' photos can't be probed.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = photoKeyFrom((await params).key);
  const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  if (!key) return notFound();
  const res = await backendFetch(`/api/photos/${key}`).catch(() => null);
  if (!res?.ok || res.headers.get("content-type") !== "image/jpeg") return notFound();
  return new Response(res.body, {
    headers: {
      "content-type": "image/jpeg",
      ...(res.headers.get("content-length") ? { "content-length": res.headers.get("content-length")! } : {}),
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
}
