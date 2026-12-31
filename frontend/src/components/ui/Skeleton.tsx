/**
 * Placeholder shapes shown while a page waits for the backend (e.g. when SOLA wakes
 * from sleep), so the screen keeps its layout instead of going blank. They fade in after
 * a short delay, so fast loads don't flash, and only pulse when motion is allowed.
 */

function Block({ className = "" }: { className?: string }) {
  return <div className={`rounded-2xl bg-surface-container motion-safe:animate-pulse ${className}`} />;
}

function Loading({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" className="sola-skeleton-fade">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/** My Wardrobe: title, filter chips and a grid of piece cards. */
export function WardrobeSkeleton() {
  return (
    <Loading label="Loading your wardrobe…">
      <div className="mx-auto max-w-[1440px] px-margin-mobile py-space-lg lg:px-margin">
        <Block className="h-3 w-32 rounded-full" />
        <Block className="mt-4 h-12 w-72 max-w-full" />
        <Block className="mt-3 h-4 w-48 rounded-full" />
        <div className="mt-space-lg flex flex-wrap gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Block key={i} className="h-9 w-24 rounded-full" />
          ))}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i}>
              <Block className="aspect-[4/5] w-full" />
              <Block className="mt-3 h-4 w-2/3 rounded-full" />
              <Block className="mt-2 h-3 w-1/3 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </Loading>
  );
}

/** AI Stylist: greeting, occasion chips and the message box (at the bottom, as in the chat). */
export function StylistSkeleton() {
  return (
    <Loading label="Loading your stylist…">
      <div className="mx-auto flex min-h-[calc(100svh-13rem)] max-w-[1440px] flex-col items-center px-margin-mobile pt-space-xl pb-3 text-center lg:px-margin">
        <Block className="h-7 w-28 rounded-full" />
        <Block className="mt-6 h-12 w-[min(36rem,100%)]" />
        <Block className="mt-3 h-12 w-[min(26rem,90%)]" />
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Block key={i} className="h-10 w-32 rounded-full" />
          ))}
        </div>
        <Block className="mt-auto h-16 w-full max-w-5xl" />
      </div>
    </Loading>
  );
}

/** My Style: title, then the inspiration column and the analysis card. */
export function StyleSkeleton() {
  return (
    <Loading label="Loading your style profile…">
      <div className="mx-auto max-w-[1440px] px-margin-mobile py-space-lg lg:px-margin">
        <Block className="h-7 w-28 rounded-full" />
        <Block className="mt-6 h-12 w-80 max-w-full" />
        <Block className="mt-3 h-4 w-[min(36rem,100%)] rounded-full" />
        <div className="mt-space-lg grid gap-6 lg:grid-cols-[2fr_3fr]">
          <div className="grid grid-cols-2 gap-4">
            <Block className="col-span-2 h-48" />
            {Array.from({ length: 4 }, (_, i) => (
              <Block key={i} className="aspect-[3/4] w-full" />
            ))}
          </div>
          <Block className="h-[28rem]" />
        </div>
      </div>
    </Loading>
  );
}
