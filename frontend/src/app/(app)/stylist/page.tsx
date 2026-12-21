export const metadata = { title: "AI Stylist — SOLA" };

/**
 * AI Stylist home. Minimal for now (the app shell lands first). The full Stitch stylist
 * layout (greeting, occasion chips, message box) comes in the next feature.
 */
export default function StylistPage() {
  return (
    <section className="mx-auto max-w-3xl px-margin-mobile pt-space-xl text-center lg:px-margin">
      <p className="label-caps text-secondary">AI Stylist</p>
      <h1 className="mt-4 font-serif text-headline-lg-mobile md:text-headline-lg">What are we dressing for today?</h1>
      <p className="mt-4 text-body-md font-light text-on-surface-variant">
        Your personal stylist is getting ready: outfits from your own wardrobe are coming soon.
      </p>
    </section>
  );
}
