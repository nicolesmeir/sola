import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/ui/Icon";
import { requireOnboardingStep } from "@/lib/onboarding/guard";

export const metadata = { title: "Your wardrobe — SOLA" };

/** Holding page until wardrobe upload ships: step 2 never ends in a 404. */
async function WardrobeStep() {
  await requireOnboardingStep("wardrobe");
  return (
    <div className="mx-auto max-w-xl pt-space-xl text-center">
      <p className="label-caps flex items-center justify-center gap-3 text-secondary">
        <span aria-hidden="true" className="h-px w-6 bg-secondary/50" />
        Step 3 · Wardrobe
        <span aria-hidden="true" className="h-px w-6 bg-secondary/50" />
      </p>
      <h1 className="mt-4 font-serif text-headline-lg-mobile md:text-headline-lg">Your style is saved</h1>
      <p className="mt-4 text-body-md font-light text-on-surface-variant">
        Wardrobe setup is next: soon you&apos;ll photograph about 10 pieces you own, and SOLA will style outfits from them.
        We&apos;ll bring you right back here when it&apos;s ready.
      </p>
      <Link
        href="/stylist"
        className="label-caps mt-space-lg inline-flex h-12 items-center gap-2 rounded-full bg-primary-container px-7 text-white transition-colors hover:bg-[#363432]"
      >
        Preview your AI stylist <Icon name="arrow_forward" size={16} />
      </Link>
    </div>
  );
}

export default function WardrobeStepPage() {
  return (
    <Suspense fallback={null}>
      <WardrobeStep />
    </Suspense>
  );
}
