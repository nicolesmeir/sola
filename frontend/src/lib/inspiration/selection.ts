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

/** The line under "Inspiration looks": how many are chosen, and what's still needed. */
export function selectionStatus(chosen: number, photos: number, { min, analyze }: { min: number; analyze: number }): string {
  if (photos === 0) return `Add ${min} or more looks. SOLA analyzes up to ${analyze} of them.`;
  const of = Math.min(analyze, photos);
  const base = `${chosen} of ${of} ${of === 1 ? "look" : "looks"} chosen for analysis`;
  if (chosen < min) return `${base}. Choose at least ${min}.`;
  return photos > analyze ? `${base} (up to ${analyze}).` : `${base}.`;
}
