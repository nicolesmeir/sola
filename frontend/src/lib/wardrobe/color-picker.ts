/** The edit dialog's color pills: up to 3 colors, and what happens when she taps a 4th. */
export const MAX_PIECE_COLORS = 3;
export const COLOR_LIMIT_NOTICE = "You can select up to 3 colors — unselect one to pick another.";

/**
 * The colors after tapping `color`: it's removed if picked, added if there's room. With 3
 * already picked, a new one is refused (`atLimit`) and the 3 stay exactly as they were.
 */
export function tapColor<C extends string>(picked: readonly C[], color: C): { colors: C[]; atLimit: boolean } {
  if (picked.includes(color)) return { colors: picked.filter((c) => c !== color), atLimit: false };
  if (picked.length >= MAX_PIECE_COLORS) return { colors: [...picked], atLimit: true };
  return { colors: [...picked, color], atLimit: false };
}
