import Link from "next/link";
import { ACCESSIBILITY_STATEMENT } from "@/lib/accessibility/statement";

export const metadata = { title: "Accessibility statement — SOLA" };

/** Accessibility statement required by Israeli accessibility regulations (IS 5568). */
export default function AccessibilityPage() {
  const { lastUpdated, coordinator } = ACCESSIBILITY_STATEMENT;
  const updated = new Date(lastUpdated).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="mx-auto flex w-full max-w-[1480px] flex-1 flex-col px-[22px] py-7 md:px-[42px] md:py-[42px] lg:px-[68px] lg:py-12">
      <header>
        <Link href="/" aria-label="SOLA home" className="inline-flex items-baseline gap-2">
          <span className="font-serif text-2xl leading-none tracking-[0.02em] md:text-[28px]">SOLA</span>
          <span className="text-[8px] font-medium tracking-[0.2em] text-secondary">ATELIER</span>
        </Link>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[680px] py-12 outline-none">
        <h1 className="font-serif text-headline-lg-mobile md:text-headline-md">Accessibility statement</h1>
        <p className="mt-2 text-body-sm text-on-surface-variant">Last updated: {updated}</p>

        <div className="mt-8 space-y-8 text-body-md text-on-surface">
          <section aria-labelledby="commitment">
            <h2 id="commitment" className="font-serif text-headline-sm">Our commitment</h2>
            <p className="mt-3">
              We want everyone to be able to use SOLA, including people with disabilities. We are
              working to make the site meet Israeli Standard 5568, which is based on the Web Content
              Accessibility Guidelines (WCAG) 2.0 at level AA.
            </p>
          </section>

          <section aria-labelledby="what-we-did">
            <h2 id="what-we-did" className="font-serif text-headline-sm">What we have done</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5">
              <li>Every page can be used with a keyboard alone, and keyboard focus is always visible.</li>
              <li>A &ldquo;Skip to main content&rdquo; link appears on the first press of Tab.</li>
              <li>Form fields have labels, and errors are announced to screen readers.</li>
              <li>Text and controls meet AA colour-contrast levels.</li>
              <li>Pages have a clear heading structure and set their language.</li>
              <li>Decorative icons and images are hidden from screen readers.</li>
              <li>Animations are turned off when your device asks for reduced motion.</li>
              <li>The site works on phones and desktops and can be zoomed to 200%.</li>
            </ul>
          </section>

          <section aria-labelledby="limitations">
            <h2 id="limitations" className="font-serif text-headline-sm">Known limitations</h2>
            <p className="mt-3">
              SOLA is in an early pilot. Some screens are still being built, and parts of the site may
              not yet be fully accessible. Clothing photos that you upload are described by their
              category and colour, which you can edit. If you find something that is hard to use,
              please tell us.
            </p>
          </section>

          <section aria-labelledby="contact">
            <h2 id="contact" className="font-serif text-headline-sm">Contact us about accessibility</h2>
            <p className="mt-3">
              If you have trouble using SOLA or want to suggest an improvement, please contact our
              accessibility coordinator. Tell us which page you were on and what happened, and we will
              get back to you as soon as we can.
            </p>
            <dl className="mt-4 space-y-1">
              {coordinator.name && (
                <div className="flex gap-2">
                  <dt className="font-medium">Name:</dt>
                  <dd>{coordinator.name}</dd>
                </div>
              )}
              {coordinator.email && (
                <div className="flex gap-2">
                  <dt className="font-medium">Email:</dt>
                  <dd>
                    <a href={`mailto:${coordinator.email}`} className="underline underline-offset-[3px]">
                      {coordinator.email}
                    </a>
                  </dd>
                </div>
              )}
              {coordinator.phone && (
                <div className="flex gap-2">
                  <dt className="font-medium">Phone:</dt>
                  <dd>
                    <a href={`tel:${coordinator.phone}`} className="underline underline-offset-[3px]">
                      {coordinator.phone}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </section>
        </div>
      </main>
    </div>
  );
}
