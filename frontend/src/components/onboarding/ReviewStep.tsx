"use client";

import Link from "next/link";
import { useActionState } from "react";
import { completeReview } from "@/app/onboarding/wardrobe/actions";
import { Icon } from "@/components/ui/Icon";
import type { InspirationView } from "@/lib/types";
import { CATEGORIES, CATEGORY_NAMES, varietyHint, type WardrobeView } from "@/lib/wardrobe/options";

/** Onboarding step 4: a quick look at what SOLA knows, then into the stylist. */
export function ReviewStep({ style, wardrobe }: { style: InspirationView; wardrobe: WardrobeView }) {
  const [state, action, pending] = useActionState(completeReview, null);
  const typed = wardrobe.items.filter((i) => i.category);
  const counts = CATEGORIES.map((c) => [c, typed.filter((i) => i.category === c).length] as const).filter(([, n]) => n > 0);
  const hint = varietyHint(wardrobe.missingForOutfits);

  return (
    <div className="mx-auto max-w-[880px] pt-space-lg">
      <header className="text-center">
        <p className="label-caps text-secondary">Style setup · Review</p>
        <h1 className="mt-4 font-serif text-headline-lg-mobile md:text-headline-lg">You&apos;re all set</h1>
        <p className="mt-3 text-body-md font-light text-on-surface-variant">Here&apos;s what SOLA will style you with.</p>
      </header>

      <section aria-labelledby="style-title" className="mt-space-lg rounded-2xl border border-surface-variant bg-surface-container-low p-6 md:p-8">
        <h2 id="style-title" className="label-caps flex items-center gap-2 text-on-surface">
          <Icon name="auto_awesome" size={18} className="text-blush-deep" /> Your style
        </h2>
        {style.summary ? (
          <>
            <p className="mt-4 font-serif text-title-editorial italic">{style.summary.aesthetic}</p>
            <p className="mt-2 text-body-md font-light text-on-surface-variant">{style.summary.summary}</p>
          </>
        ) : (
          <p className="mt-4 text-body-md font-light text-on-surface-variant">
            Not analyzed yet. SOLA will use your questionnaire answers for now.{" "}
            <Link href="/onboarding/inspiration" className="text-blush-ink underline underline-offset-4">
              Analyze your inspiration
            </Link>{" "}
            whenever you like.
          </p>
        )}
      </section>

      <section aria-labelledby="wardrobe-title" className="mt-space-md rounded-2xl border border-surface-variant bg-surface-container-low p-6 md:p-8">
        <div className="flex items-center justify-between gap-4">
          <h2 id="wardrobe-title" className="label-caps flex items-center gap-2 text-on-surface">
            <Icon name="checkroom" size={18} className="text-blush-deep" /> Your wardrobe · {typed.length} pieces
          </h2>
          <Link href="/onboarding/wardrobe" className="label-caps text-blush-ink underline-offset-4 hover:underline">
            Edit
          </Link>
        </div>
        <ul className="mt-4 flex flex-wrap gap-2">
          {counts.map(([c, n]) => (
            <li key={c} className="rounded-full bg-surface-container px-4 py-1.5 text-body-sm">
              {CATEGORY_NAMES[c]} · {n}
            </li>
          ))}
        </ul>
        <ul className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-6">
          {typed.slice(0, 12).map((i) => (
            <li key={i.id} className="aspect-[3/4] overflow-hidden rounded-lg bg-surface-container">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i.url} alt="" className="h-full w-full object-cover" />
            </li>
          ))}
        </ul>
        {hint && <p className="mt-4 text-body-sm text-blush-ink">{hint}</p>}
      </section>

      <form action={action} className="mt-space-lg flex flex-col items-end gap-2">
        {state?.error && (
          <p role="alert" className="text-body-sm text-error">
            {state.error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="label-caps inline-flex h-12 items-center gap-2 rounded-full bg-primary-container px-7 text-white transition-colors hover:bg-[#363432] disabled:opacity-60"
        >
          {pending ? "Saving…" : "Start styling"}
          {!pending && <Icon name="arrow_forward" size={16} />}
        </button>
      </form>
    </div>
  );
}
