"use client";

import { Icon } from "@/components/ui/Icon";

/**
 * Shown when a page can't load, e.g. the backend didn't answer even after waiting for it
 * to wake up. retry() re-fetches the page from the server.
 */
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="mx-auto max-w-md px-margin-mobile py-space-2xl text-center">
      <h1 className="font-serif text-headline-lg-mobile">Just a moment</h1>
      <p className="mt-4 text-body-md font-light text-on-surface-variant">
        SOLA took a little too long to answer. Please try again.
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="label-caps mt-space-lg inline-flex h-12 items-center gap-2 rounded-full bg-primary-container px-7 text-white transition-colors hover:bg-[#363432]"
      >
        <Icon name="refresh" size={16} /> Try again
      </button>
    </div>
  );
}
