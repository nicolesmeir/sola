/**
 * Inspiration looks (pure, so unit tests can import it). Since 2026-12-28 a student keeps 3–8
 * looks and SOLA analyzes all of them. Only a student who uploaded more than 8 before then
 * (when 15 were allowed) chooses which 8 to use, and nothing of hers is deleted.
 */

/** The line under "Inspiration looks": how many she has, and that all of them are analyzed. */
export function galleryStatus(count: number, { min, max }: { min: number; max: number }): string {
  if (count === 0) return `Add ${min} to ${max} looks. SOLA analyzes all of them.`;
  const have = `${count} of ${max} ${max === 1 ? "look" : "looks"}`;
  if (count < min) return `${have} · Add at least ${min} for the analysis.`;
  return `${have} · All of them are in your analysis.`;
}

/**
 * Only for a student with more than `max` looks from before the limit: how many she chose and
 * what to do. Her looks stay until she deletes them.
 */
export function chooseStatus(chosen: number, count: number, { min, max }: { min: number; max: number }): string {
  const base = `You have ${count} looks from before, and SOLA now analyzes up to ${max}. Choose which ${max} to use (${chosen} chosen). Your other looks stay until you delete them.`;
  return chosen < min ? `${base} Choose at least ${min}.` : base;
}

/**
 * The choice after tapping a look (only while she must choose): removed if chosen, added if
 * there's room (kept in gallery order), or null when all slots are taken and the look isn't chosen.
 */
export function toggleLook(chosen: readonly string[], key: string, gallery: readonly string[], max: number): string[] | null {
  if (chosen.includes(key)) return chosen.filter((k) => k !== key);
  if (chosen.length >= max) return null;
  const next = new Set([...chosen, key]);
  return gallery.filter((k) => next.has(k));
}
