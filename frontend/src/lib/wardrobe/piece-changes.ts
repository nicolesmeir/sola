/** The edit dialog's values: what it opened with, or what she has now. */
export type PieceDraft = { name: string; category: string | null; colors: readonly string[] };

/**
 * True when closing would lose something: a different (trimmed) name, type or set of colors.
 * Color order doesn't count, so unpicking and re-picking the same colors isn't a change.
 */
export function hasUnsavedChanges(initial: PieceDraft, current: PieceDraft): boolean {
  const sorted = (c: readonly string[]) => [...c].sort().join(",");
  return (
    initial.name.trim() !== current.name.trim() ||
    initial.category !== current.category ||
    sorted(initial.colors) !== sorted(current.colors)
  );
}
