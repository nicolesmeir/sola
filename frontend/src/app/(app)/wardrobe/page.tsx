import Link from "next/link";
import { Suspense } from "react";
import { WardrobeSkeleton } from "@/components/ui/Skeleton";
import { Icon } from "@/components/ui/Icon";
import { BackToTopButton } from "@/components/ui/BackToTopButton";
import { WardrobeManager } from "@/components/wardrobe/WardrobeManager";
import { backendFetch } from "@/lib/api/backend";
import { requireProfile, STEP_PATH } from "@/lib/onboarding/guard";
import { isAfter } from "@/lib/onboarding/steps";
import type { WardrobeView } from "@/lib/wardrobe/options";

export const metadata = { title: "My Wardrobe — SOLA" };

/** My Wardrobe: add, edit and delete pieces any time (after the wardrobe step is reached). */
async function Wardrobe() {
  const { step } = await requireProfile(); // shared with the shell (cached per request)
  if (step !== "wardrobe" && !isAfter(step, "wardrobe")) {
    return (
      <div className="mx-auto max-w-md px-margin-mobile py-space-2xl text-center">
        <h1 className="font-serif text-headline-lg-mobile">My Wardrobe</h1>
        <p className="mt-4 text-body-md font-light text-on-surface-variant">
          Your wardrobe opens after the first style setup steps. It only takes a few minutes.
        </p>
        <Link
          href={STEP_PATH[step]}
          className="label-caps mt-space-lg inline-flex h-12 items-center gap-2 rounded-full bg-primary-container px-7 text-white hover:bg-[#363432]"
        >
          Continue setup <Icon name="arrow_forward" size={16} />
        </Link>
      </div>
    );
  }
  const res = await backendFetch("/api/wardrobe");
  if (!res.ok) throw new Error(`SOLA backend /api/wardrobe failed with ${res.status}`);
  return (
    <>
      <WardrobeManager initial={(await res.json()) as WardrobeView} mode="closet" />
      <BackToTopButton />
    </>
  );
}

export default function WardrobePage() {
  return (
    <Suspense fallback={<WardrobeSkeleton />}>
      <Wardrobe />
    </Suspense>
  );
}
