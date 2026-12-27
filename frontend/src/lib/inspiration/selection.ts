/** Choosing which inspiration looks the AI analyzes (pure, so unit tests can import it). */

/**
 * The selection after tapping a look: removed if chosen, added if there's room (kept in
 * gallery order), or null when all slots are taken and the look isn't chosen.
 */
export function toggleLook(selected: readonly string[], key: string, gallery: readonly string[], max: number): string[] | null {
  if (selected.includes(key)) return selected.filter((k) => k !== key);
  if (selected.length >= max) return null;
  const next = new Set([...selected, key]);
  return gallery.filter((k) => next.has(k));
}

/**
 * The line under "Inspiration looks" (wording approved 2026-12-27): how many are selected,
 * the 3–8 rule, and, once all 8 spots are taken, that one must be deselected first.
 */
export function selectionStatus(chosen: number, photos: number, { min, analyze }: { min: number; analyze: number }): string {
  if (photos === 0) return `Add ${min} or more looks. SOLA analyzes up to ${analyze} of them.`;
  const selected = `${chosen} ${chosen === 1 ? "look" : "looks"} selected · Choose ${min}–${analyze} for analysis.`;
  if (chosen >= analyze && photos > analyze) return `${selected} All ${analyze} spots are taken: deselect a look to choose another.`;
  return selected;
}
