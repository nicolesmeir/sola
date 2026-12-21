"use client";

import { Icon } from "@/components/ui/Icon";
import type { Outfit } from "@/lib/stylist/types";
import { CATEGORY_NAMES } from "@/lib/wardrobe/options";

/**
 * One recommended outfit as a collage of the student's own photos (Stitch
 * `outfit_recommendations_simplified`): the main piece large, the rest beside it.
 */
export function OutfitCard({
  outfit,
  selected,
  disabled,
  onSelect,
}: {
  outfit: Outfit;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const [main, ...rest] = outfit.items;
  return (
    <article aria-label={outfit.title} className="flex flex-col rounded-2xl bg-surface-container-lowest p-4 shadow-sm md:p-5">
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-container-low p-2">
        <figure className={`relative overflow-hidden rounded-lg bg-surface-container ${rest.length ? "col-span-2 row-span-2" : "col-span-3"} aspect-[3/4]`}>
          {/* Private photo via a short-lived signed link: next/image would proxy it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={main.url} alt={main.name || CATEGORY_NAMES[main.category]} className="h-full w-full object-cover" />
        </figure>
        {rest.map((item) => (
          <figure key={item.id} className="relative aspect-square overflow-hidden rounded-lg bg-surface-container">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.url} alt={item.name || CATEGORY_NAMES[item.category]} className="h-full w-full object-cover" />
          </figure>
        ))}
      </div>
      <h3 className="mt-4 font-serif text-title-editorial">{outfit.title}</h3>
      <p className="mt-2 text-body-sm leading-relaxed font-light text-on-surface-variant">{outfit.explanation}</p>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {outfit.items.map((i) => (
          <li key={i.id} className="rounded-full bg-surface-container px-3 py-1 text-[0.75rem] text-on-surface">
            {i.name || CATEGORY_NAMES[i.category]}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onSelect}
        disabled={disabled || selected}
        aria-pressed={selected}
        className={`label-caps mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 transition-colors ${
          selected ? "bg-blush-deep text-white" : "bg-primary-container text-white hover:bg-[#363432] disabled:opacity-50"
        }`}
      >
        {selected ? (
          <>
            Selected <Icon name="check" size={16} />
          </>
        ) : (
          <>
            Select outfit <Icon name="arrow_forward" size={16} />
          </>
        )}
      </button>
    </article>
  );
}
