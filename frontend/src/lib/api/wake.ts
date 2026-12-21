/**
 * Railway puts idle services to sleep. When the frontend wakes up first, its first calls
 * to the backend can fail with "connection refused/timed out" while the backend is still
 * starting (seen live as a server error, digest 3227098399). Those requests never reached
 * the backend, so retrying them is safe for any method.
 */
const CONNECT_ERRORS = new Set(["ECONNREFUSED", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH"]);

/**
 * Waits between attempts while the backend boots: about 45 s in total. Measured live on
 * Railway dev (2026-12-21): a fully asleep backend took ~13 s after the frontend to start
 * listening, and its private address a few seconds more; 15 s was not enough.
 */
export const WAKE_DELAYS_MS = [250, 500, 1000, 2000, 3000, 4000, 5000, 5000, 5000, 5000, 5000, 5000];

/** True if `err` (from fetch) means the connection was never established. */
export function isBackendAsleep(err: unknown): boolean {
  let notSent = false;
  const collect = (e: unknown, depth: number) => {
    if (!e || typeof e !== "object" || depth > 3) return;
    const { code, syscall, cause, errors } = e as { code?: unknown; syscall?: unknown; cause?: unknown; errors?: unknown };
    // Only failures while *connecting* (or resolving the name): the request wasn't sent.
    if (syscall === "connect" && typeof code === "string" && CONNECT_ERRORS.has(code)) notSent = true;
    if (syscall === "getaddrinfo" && code === "EAI_AGAIN") notSent = true;
    if (code === "UND_ERR_CONNECT_TIMEOUT") notSent = true;
    collect(cause, depth + 1);
    if (Array.isArray(errors)) for (const x of errors) collect(x, depth + 1);
  };
  collect(err, 0);
  return notSent;
}

/** Runs `attempt`, retrying only while the backend is still waking up. */
export async function whileWaking<T>(
  attempt: () => Promise<T>,
  { delays = WAKE_DELAYS_MS, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) } = {},
): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await attempt();
    } catch (err) {
      if (i >= delays.length || !isBackendAsleep(err)) throw err;
      await sleep(delays[i]);
    }
  }
}
