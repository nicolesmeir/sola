/** Long edge of photos sent from the browser: fast on phone data, enough detail for styling. */
export const UPLOAD_EDGE = 1600;

/** Scales (w, h) down to fit inside a max×max box, keeping the aspect ratio. Never enlarges. */
export function fitWithin(w: number, h: number, max = UPLOAD_EDGE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/** How many of the chosen files still fit, and whether some were left out. */
export function takeFiles<T>(files: readonly T[], have: number, max: number): { take: T[]; skipped: number } {
  const room = Math.max(0, max - have);
  return { take: files.slice(0, room), skipped: Math.max(0, files.length - room) };
}
