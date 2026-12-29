/**
 * How long the piece dialog waits for a save or delete before giving up. Close and Esc are
 * locked only while a request is in flight, so this bounds how long that can be: a request
 * that never answers ends in "We couldn't save this piece. Please try again." instead of a
 * dialog that stays stuck. Long enough for a sleeping Railway service to wake up.
 */
export const PIECE_REQUEST_TIMEOUT_MS = 20_000;

export class RequestTimedOut extends Error {
  constructor(ms: number) {
    super(`No answer after ${ms} ms`);
    this.name = "RequestTimedOut";
  }
}

/**
 * Settles with the request, or rejects with RequestTimedOut after `ms`, whichever comes first.
 * A late answer is ignored (saving the same piece again is safe).
 */
export function withTimeout<T>(request: Promise<T>, ms = PIECE_REQUEST_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new RequestTimedOut(ms)), ms);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}
