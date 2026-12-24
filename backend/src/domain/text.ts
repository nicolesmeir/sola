/**
 * Shortens AI-written text for display without ever cutting a word in half.
 * Within `max` characters it keeps as many complete sentences as fit; if even the first
 * sentence is too long, it ends at the last whole word and adds "…".
 */
export function clampText(text: string, max: number): string {
  const t = text.normalize("NFC").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  // Only the start can be kept, so search a bounded window (keeps the regex work tiny).
  const head = t.slice(0, max * 4);

  // Whole sentences that fit (a sentence ends with . ! or ? plus an optional closing quote).
  const sentences = head.match(/[^.!?]+[.!?]+["”’)]*\s*/g) ?? [];
  let kept = "";
  for (const s of sentences) {
    if ((kept + s).trimEnd().length > max) break;
    kept += s;
  }
  if (kept.trim().length >= max * 0.4) return kept.trim();

  // Otherwise the longest run of whole words, then an ellipsis.
  // Code points, not UTF-16 units, so an emoji is never split in half.
  const room = Array.from(head).slice(0, max - 1).join("");
  const cut = room.lastIndexOf(" ");
  const words = (cut > 0 ? room.slice(0, cut) : room).replace(/[\s,;:–—-]+$/u, "");
  return `${words}…`;
}
