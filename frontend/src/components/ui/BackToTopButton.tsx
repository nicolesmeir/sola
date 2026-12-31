"use client";

import { useEffect, useState } from "react";

/** How far down (px) she scrolls before the button appears. */
export const BACK_TO_TOP_AFTER = 350;

/**
 * A small round "Back to top" button, bottom-right, shown once the page is scrolled past
 * BACK_TO_TOP_AFTER. Above the phone's bottom nav (and iPhone home bar); scrolls smoothly unless
 * she prefers reduced motion. Focus goes to the top of the page too, so a keyboard user carries
 * on from there instead of being left on a button that just disappeared.
 */
export function BackToTopButton() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const update = () => setShown(window.scrollY > BACK_TO_TOP_AFTER);
    update(); // e.g. a reload that lands mid-page
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  if (!shown) return null;
  return (
    <button
      type="button"
      aria-label="Back to top"
      onClick={() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
        document.getElementById("main")?.focus({ preventScroll: true });
      }}
      className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 flex h-11 w-11 items-center justify-center rounded-full border border-outline-variant bg-surface-bright/95 text-on-surface shadow-md backdrop-blur-sm transition-colors hover:bg-blush-wash md:right-8 md:bottom-8"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </button>
  );
}
