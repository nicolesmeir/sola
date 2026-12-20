type SolaMarkProps = {
  className?: string;
  /** Accessible name; omit when the mark sits next to the "SOLA" wordmark. */
  title?: string;
};

/**
 * SOLA brand symbol — a sun ("sol") resting on a clothes hanger:
 * styling from the wardrobe you already own.
 * The hanger uses currentColor so it follows the surrounding text colour.
 * Keep in sync with src/app/icon.svg (the browser-tab icon).
 */
export function SolaMark({ className = "", title }: SolaMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      <circle cx="16" cy="8" r="4.5" fill="var(--color-blush-deep)" />
      <path
        d="M16 12.5 L4.5 24.5 H27.5 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
