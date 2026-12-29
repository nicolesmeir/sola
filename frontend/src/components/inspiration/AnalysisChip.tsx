import { Icon } from "@/components/ui/Icon";

/**
 * Shown only to a student who still has more than 8 looks from before the 3–8 limit: on each
 * look, whether SOLA uses it, and a tap to change that. "In analysis" is filled; "Use in
 * analysis" is outlined (disabled once 8 are chosen). Everyone else has no choice to make:
 * all of her looks are analyzed.
 */
export function AnalysisChip({
  n,
  chosen,
  full,
  busy,
  onToggle,
}: {
  n: number;
  chosen: boolean;
  full: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  const blocked = !chosen && full;
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={busy || blocked}
      aria-pressed={chosen}
      aria-label={
        chosen
          ? `Look ${n} is in the analysis. Remove it from the analysis`
          : blocked
            ? `Look ${n}: the analysis is full, deselect a look first`
            : `Use look ${n} in the analysis`
      }
      title={blocked ? "All 8 analysis spots are taken. Deselect a look to choose this one." : undefined}
      className={`label-caps absolute bottom-2 left-2 inline-flex h-8 items-center gap-1 rounded-full px-2.5 shadow-sm transition-colors disabled:cursor-not-allowed ${
        chosen
          ? "bg-primary-container text-white hover:bg-[#363432]"
          : "border border-blush bg-surface-bright/95 text-on-surface hover:bg-blush-wash disabled:opacity-60"
      }`}
    >
      <Icon name={chosen ? "check" : "add"} size={14} />
      {chosen ? "In analysis" : "Use in analysis"}
    </button>
  );
}
