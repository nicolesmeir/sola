/**
 * Cold starts (Railway Free plan: every service sleeps after 5–10 idle minutes). The
 * frontend is the only service students reach, so it wakes first. On any page request it
 * also wakes the private backend in the background (GET /health), at most once a minute,
 * so the backend is usually ready by the time a student has signed in. Best effort only:
 * failures are ignored, and real requests still retry while the backend boots (wake.ts).
 */
import { whileWaking } from "./wake";

export const WARM_INTERVAL_MS = 60_000;
let lastWarm = Number.NEGATIVE_INFINITY;

/** True when the last warm-up started at least `interval` ago (and records this one). */
export function claimWarmUp(now: number, interval = WARM_INTERVAL_MS): boolean {
  if (now - lastWarm < interval) return false;
  lastWarm = now;
  return true;
}

/** Test hook. */
export function resetWarmUp() {
  lastWarm = Number.NEGATIVE_INFINITY;
}

/** Pings the backend's health check, retrying while it boots. Never throws. */
export async function warmBackend(
  backendUrl: string,
  { fetch: doFetch = fetch, delays }: { fetch?: typeof fetch; delays?: number[] } = {},
): Promise<boolean> {
  try {
    const res = await whileWaking(() => doFetch(`${backendUrl}/health`, { cache: "no-store", signal: AbortSignal.timeout(10_000) }), delays ? { delays, sleep: async () => {} } : undefined);
    return res.ok;
  } catch {
    return false;
  }
}
