"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { completeWardrobe, deletePiece, updatePiece, uploadPiece, type Tagging } from "@/app/onboarding/wardrobe/actions";
import { shrinkPhoto } from "@/lib/inspiration/shrink";
import { takeFiles } from "@/lib/inspiration/resize";
import { matchesSearch } from "@/lib/wardrobe/search";
import type { Category } from "@/lib/types";
import {
  CATEGORIES,
  CATEGORY_NAMES,
  COLOR_SWATCHES,
  COLORS,
  colorLabel,
  itemTitle,
  missingForOutfits,
  missingPieceFields,
  PIECE_FIELD_ERRORS,
  varietyHint,
  type Color,
  type WardrobeItem,
  type WardrobeView,
} from "@/lib/wardrobe/options";
import { COLOR_LIMIT_NOTICE, tapColor } from "@/lib/wardrobe/color-picker";
import { duplicateNote, photoSha256 } from "@/lib/wardrobe/photo-hash";
import { withTimeout } from "@/lib/wardrobe/request-timeout";
import { TAGGING_NOTE } from "@/lib/wardrobe/tagging";

/** How long the "Piece saved" / "Piece deleted" toast stays. */
const TOAST_MS = 2500;

const ANTHROPIC_PRIVACY = "https://www.anthropic.com/legal/privacy";


/**
 * Onboarding step 3 (Stitch `digital_wardrobe_setup`) and My Wardrobe (Stitch
 * `my_wardrobe_digital_closet_simplified`), without the filler. One photo per piece; AI
 * suggests type, colors and name when it's on; the student can always edit or delete.
 */
export function WardrobeManager({ initial, mode }: { initial: WardrobeView; mode: "onboarding" | "closet" }) {
  const { min, goal, max } = initial.limits;
  const [items, setItems] = useState(initial.items);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [filter, setFilter] = useState<Category | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<WardrobeItem | null>(null);
  const [continued, continueAction, continuing] = useActionState(completeWardrobe, null);

  const typed = items.filter((i) => i.category !== null).length;
  const hint = varietyHint(missingForOutfits(items.map((i) => i.category)));
  const shown = (filter === "all" ? items : items.filter((i) => i.category === filter)).filter((i) => matchesSearch(i, searchQuery));
  const noMatches = items.length > 0 && shown.length === 0 && searchQuery.trim() !== "";
  const counts = useMemo(() => Object.fromEntries(CATEGORIES.map((c) => [c, items.filter((i) => i.category === c).length])), [items]);

  async function addFiles(list: FileList | File[]) {
    setError(null);
    setNote(null);
    const { take, skipped } = takeFiles([...list], items.length, max);
    if (!take.length) return setError(`Your wardrobe can hold up to ${max} pieces.`);
    setUploading(true);
    let failed: string | null = null;
    let untagged: Exclude<Tagging, "tagged" | "off"> | null = null;
    let added = 0;
    // Photos already in her wardrobe. The backend decides (it sees every device's uploads and
    // deletions); the only check made here is a photo picked twice in this same batch after it
    // was just added, which the backend would refuse anyway, so no request is sent for it.
    let duplicates = 0;
    const addedNow = new Set<string>();
    for (const [i, file] of take.entries()) {
      setStatus(`Adding piece ${i + 1} of ${take.length}…`);
      const photo = await shrinkPhoto(file);
      const sha256 = await photoSha256(photo).catch(() => null);
      if (sha256 && addedNow.has(sha256)) {
        duplicates++;
        continue;
      }
      const form = new FormData();
      form.append("photo", photo, "piece.jpg");
      const res = await uploadPiece(form);
      if ("error" in res) {
        if ("duplicate" in res) duplicates++;
        else failed = res.error;
      } else {
        setItems((p) => [...p, res.item]);
        added++;
        if (sha256) addedNow.add(sha256);
        if (res.tagging !== "tagged" && res.tagging !== "off") untagged = res.tagging;
      }
    }
    setUploading(false);
    setStatus(null);
    // New pieces must be visible: clear the search and show All, but only if something was added.
    if (added) {
      setSearchQuery("");
      setFilter("all");
    }
    if (untagged) setNote(TAGGING_NOTE[untagged]);
    const problem = failed ?? (skipped ? `Only ${max} pieces fit, so ${skipped} ${skipped === 1 ? "photo was" : "photos were"} left out.` : null);
    const message = [problem, duplicateNote(duplicates)].filter(Boolean).join(" ");
    if (message) setError(message);
  }

  async function quickType(item: WardrobeItem, category: Category) {
    setError(null);
    const res = await updatePiece(item.id, { category });
    if ("error" in res) setError(res.error);
    else setItems((p) => p.map((x) => (x.id === item.id ? res.item : x)));
  }

  const uploadButton = (label: string) => (
    <>
      <input
        id="wardrobe-files"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="sr-only"
        disabled={uploading || items.length >= max}
        onChange={(e) => {
          if (e.target.files?.length) void addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <label
        htmlFor="wardrobe-files"
        className={`label-caps inline-flex h-12 cursor-pointer items-center gap-2 rounded-full bg-primary-container px-7 text-white transition-colors hover:bg-[#363432] ${
          uploading || items.length >= max ? "pointer-events-none opacity-50" : ""
        }`}
      >
        <Icon name="add_a_photo" size={16} /> {label}
      </label>
    </>
  );

  // "Piece saved" / "Piece deleted": shown only after the request succeeds, gone after 2.5 s.
  // A new one restarts the timer (and is announced again, via the key); none fires after unmount.
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function showToast(text: string) {
    clearTimeout(toastTimer.current);
    setToast((t) => ({ id: (t?.id ?? 0) + 1, text }));
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  return (
    <div className={mode === "onboarding" ? "mx-auto max-w-[1040px] pt-space-lg" : "mx-auto max-w-[1440px] px-margin-mobile py-space-lg lg:px-margin"}>
      {mode === "onboarding" ? (
        <header className="rounded-2xl bg-gradient-to-br from-surface-container-low to-blush-wash/60 p-6 md:p-10">
          <p className="label-caps text-secondary">Style setup · Wardrobe</p>
          <h1 className="mt-3 font-serif text-headline-lg-mobile md:text-headline-lg">Build your wardrobe with ease</h1>
          <p className="mt-3 max-w-2xl text-body-md font-light text-on-surface-variant">
            Photograph a few favourite everyday pieces, one per photo, laid flat or on a hanger. Add at least {min} to
            continue; {goal} gives SOLA much more to style with. You can add more any time.
          </p>
          <div className="mt-6 max-w-md">
            <div className="flex items-center justify-between text-body-sm">
              <span className="text-on-surface">
                {Math.min(typed, goal)} of {goal} pieces
              </span>
              <span className="text-on-surface-variant">{typed >= min ? "Ready to continue" : `${min - typed} more to continue`}</span>
            </div>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-variant"
              role="progressbar"
              aria-label="Wardrobe pieces added"
              aria-valuemin={0}
              aria-valuemax={goal}
              aria-valuenow={Math.min(typed, goal)}
            >
              <div className="h-full rounded-full bg-blush-deep transition-all duration-500" style={{ width: `${(Math.min(typed, goal) / goal) * 100}%` }} />
            </div>
          </div>
        </header>
      ) : (
        <header className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="label-caps text-on-surface-variant">Your collection</p>
            <h1 className="mt-3 font-serif text-headline-lg-mobile md:text-headline-lg">My Wardrobe</h1>
            <p className="mt-2 text-body-md font-light text-on-surface-variant">
              {items.length} {items.length === 1 ? "piece" : "pieces"} in your wardrobe.
            </p>
          </div>
          {uploadButton("Add clothing")}
        </header>
      )}

      {mode === "onboarding" && (
        <div className="mt-space-md flex flex-col items-center rounded-2xl border border-dashed border-outline-variant bg-surface-container-lowest px-6 py-space-lg text-center">
          <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
            <Icon name="checkroom" size={22} />
          </span>
          <p className="mt-4 font-serif text-title-editorial">Snap or choose your pieces</p>
          <p className="mt-1 max-w-md text-body-sm text-on-surface-variant">
            Soft natural light and the whole piece in frame work best. You can pick several photos at once.
          </p>
          <div className="mt-6">{uploadButton("Add pieces")}</div>
        </div>
      )}

      <div className="mt-6 space-y-2 text-center text-body-sm">
        {initial.taggingAvailable && (
          <p className="mx-auto max-w-xl text-on-surface-variant">
            <Icon name="lock" size={14} className="mr-1 align-[-2px]" />
            To suggest each piece&apos;s type, colors and name, SOLA sends the photo to Anthropic, our AI provider (Claude).
            Your photos stay private to your account.{" "}
            <a href={ANTHROPIC_PRIVACY} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-blush-ink">
              Anthropic&apos;s privacy policy
            </a>
          </p>
        )}
        {!initial.taggingAvailable && (
          <p className="text-on-surface-variant">
            <Icon name="info" size={14} className="mr-1 align-[-2px]" />
            Automatic tagging isn&apos;t switched on yet, so choose each piece&apos;s type below. It only takes a tap.
          </p>
        )}
        <p aria-live="polite" className="min-h-5 text-on-surface-variant">
          {status ?? note}
        </p>
        {error && (
          <p role="alert" className="text-error">
            {error}
          </p>
        )}
        {hint && items.length > 0 && <p className="text-blush-ink">{hint}</p>}
      </div>

      {mode === "closet" && items.length > 0 && (
        <div role="search" className="relative mt-space-md max-w-md">
          <label htmlFor="wardrobe-search" className="sr-only">
            Search your wardrobe
          </label>
          <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-on-surface-variant" />
          <input
            ref={searchRef}
            id="wardrobe-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, type, or color..."
            autoComplete="off"
            className="w-full rounded-full border border-outline-variant bg-surface-container-lowest py-2.5 pr-11 pl-11 text-[16px] outline-none focus:border-blush-deep md:text-body-md [&::-webkit-search-cancel-button]:appearance-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearchQuery("");
                searchRef.current?.focus();
              }}
              className="absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container"
            >
              <Icon name="close" size={18} />
            </button>
          )}
        </div>
      )}

      {mode === "closet" && items.length > 0 && (
        <div role="group" aria-label="Filter by type" className="mt-space-md flex flex-wrap gap-2">
          {(["all", ...CATEGORIES] as const)
            .filter((c) => c === "all" || counts[c] > 0)
            .map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={filter === c}
                onClick={() => setFilter(c)}
                className={`label-caps rounded-full px-4 py-2 transition-colors ${
                  filter === c ? "bg-primary-container text-white" : "bg-surface-container text-on-surface hover:bg-blush-wash"
                }`}
              >
                {c === "all" ? `All (${items.length})` : `${CATEGORY_NAMES[c]} (${counts[c]})`}
              </button>
            ))}
        </div>
      )}

      {/* The live region is always on the page (empty when there are results) so "no matches" is
          announced; only the message is inside it, the Clear search button sits just outside. */}
      <div className={noMatches ? "mt-space-md rounded-xl bg-surface-container-low px-6 py-10 text-center" : undefined}>
        <p role="status" className="text-center text-body-md text-on-surface-variant">
          {noMatches ? "No pieces match your search." : ""}
        </p>
        {noMatches && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              searchRef.current?.focus();
            }}
            className="label-caps mt-4 inline-flex h-11 items-center rounded-full border border-outline-variant px-5 hover:bg-surface-container"
          >
            Clear search
          </button>
        )}
      </div>

      {items.length > 0 && (
        <ul className="mt-space-md grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
          {shown.map((item) => (
            <li key={item.id} className="flex flex-col">
              <button
                type="button"
                onClick={() => setEditing(item)}
                aria-label={`Edit ${itemTitle(item)}`}
                className="group relative aspect-[3/4] overflow-hidden rounded-xl bg-surface-container-low shadow-sm"
              >
                {/* Private photo from SOLA's own /photos route (session and owner checked); next/image would add another proxy. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.url} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                <span className="absolute top-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-surface-bright/90 text-on-surface shadow-sm">
                  <Icon name="edit" size={16} />
                </span>
              </button>
              <p className="mt-3 font-serif text-[1.05rem] leading-snug">{itemTitle(item)}</p>
              {item.category ? (
                <p className="label-caps mt-1 text-on-surface-variant">
                  {CATEGORY_NAMES[item.category]}
                  {item.colors.length > 0 && ` · ${item.colors.map(colorLabel).join(", ")}`}
                </p>
              ) : (
                <label className="mt-2 block">
                  <span className="sr-only">Type of this piece</span>
                  <select
                    defaultValue=""
                    onChange={(e) => e.target.value && void quickType(item, e.target.value as Category)}
                    className="w-full rounded-lg border border-blush bg-blush-wash px-3 py-2.5 text-body-sm text-on-surface"
                  >
                    <option value="" disabled>
                      Choose type…
                    </option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_NAMES[c]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </li>
          ))}
        </ul>
      )}

      {mode === "onboarding" && (
        <form action={continueAction} className="mt-space-lg flex flex-col items-end gap-2">
          {continued?.error && (
            <p role="alert" className="text-body-sm text-error">
              {continued.error}
            </p>
          )}
          <button
            type="submit"
            disabled={uploading || continuing || typed < min}
            className="label-caps inline-flex h-12 items-center gap-2 rounded-full bg-primary-container px-7 text-white transition-colors hover:bg-[#363432] disabled:opacity-50"
          >
            {continuing ? "Saving…" : "Continue to review"}
            {!continuing && <Icon name="arrow_forward" size={16} />}
          </button>
          {typed < min && <p className="text-body-sm text-on-surface-variant">Add {min - typed} more {min - typed === 1 ? "piece" : "pieces"} with a type to continue.</p>}
        </form>
      )}

      {editing && (
        <EditDialog
          key={editing.id} // a fresh dialog for each piece: no color notice, edits or pending delete question carried over
          item={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setItems((p) => p.map((x) => (x.id === saved.id ? saved : x)));
            setEditing(null);
            showToast("Piece saved");
          }}
          onDeleted={(id) => {
            setItems((p) => p.filter((x) => x.id !== id));
            setEditing(null);
            showToast("Piece deleted");
          }}
        />
      )}

      {/* Always on the page (empty when quiet) so the message is announced when it appears. */}
      {/* On phones it sits above the back-to-top button (5rem up, 44px tall) and so clear of the
          footer's Accessibility statement link and the bottom navigation; desktop is unchanged. */}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 md:bottom-8">
        {toast && (
          <p key={toast.id} className="rounded-full bg-primary-container px-5 py-2.5 text-body-sm text-white shadow-lg">
            {toast.text}
          </p>
        )}
      </div>
    </div>
  );
}

function EditDialog({
  item,
  onClose,
  onSaved,
  onDeleted,
}: {
  item: WardrobeItem;
  onClose: () => void;
  onSaved: (i: WardrobeItem) => void;
  onDeleted: (id: string) => void;
}) {
  const [category, setCategory] = useState<Category | null>(item.category);
  const [colors, setColors] = useState<Color[]>(item.colors);
  // Shown when she taps a 4th color; gone as soon as she unpicks one (or closes the dialog).
  const [colorLimit, setColorLimit] = useState(false);
  const [name, setName] = useState(item.name);
  const [error, setError] = useState<string | null>(null);
  // Field messages appear after the first Save, and each one goes away as soon as that field is filled.
  const [triedSave, setTriedSave] = useState(false);
  const missing = triedSave ? missingPieceFields({ name, category, colors }) : [];
  // What's in flight: Save shows "Saving…" only for a save, and every action waits for it.
  const [pending, setPending] = useState<"save" | "delete" | null>(null);
  const isSaving = pending === "save";
  const busy = pending !== null;
  // Set synchronously, so a fast double-click can't start a second request before React redraws.
  const inFlight = useRef(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const typeRef = useRef<HTMLFieldSetElement>(null);
  const colorsRef = useRef<HTMLFieldSetElement>(null);

  // Native modal dialog: focus trap, Esc to close, backdrop.
  const open = (el: HTMLDialogElement | null) => {
    ref.current = el;
    if (el && !el.open) el.showModal();
  };

  function toggleColor(c: Color) {
    const next = tapColor(colors, c);
    setColors(next.colors);
    setColorLimit(next.atLimit);
  }

  /**
   * Runs one request at a time; always lets her try again, even if the request throws or never
   * answers (withTimeout gives up after 20 s), so Close and Esc are never locked for good.
   */
  async function once(kind: "save" | "delete", run: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(kind);
    setError(null);
    try {
      await run();
    } catch {
      setError(kind === "save" ? "We couldn't save this piece. Please try again." : "We couldn't delete this piece. Please try again.");
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  }

  async function save() {
    if (inFlight.current) return;
    setError(null);
    // Save and Enter in Name both land here, so both show the same per-field messages.
    const stillMissing = missingPieceFields({ name, category, colors });
    if (stillMissing.length || !category) {
      setTriedSave(true);
      // Take her to the first field that needs her (name, then type, then colors).
      const first = { name: nameRef, type: typeRef, colors: colorsRef }[stillMissing[0] ?? "type"].current;
      if (first instanceof HTMLInputElement) first.focus();
      else first?.querySelector<HTMLButtonElement>("button")?.focus();
      return;
    }
    await once("save", async () => {
      const res = await withTimeout(updatePiece(item.id, { category, colors, name: name.trim() }));
      if ("error" in res) setError(res.error);
      else onSaved(res.item);
    });
  }

  function cancelDelete() {
    setConfirmDelete(false);
    // Back to the button she pressed, once it's on screen again.
    requestAnimationFrame(() => deleteRef.current?.focus());
  }

  async function remove() {
    if (inFlight.current) return;
    if (!confirmDelete) return setConfirmDelete(true); // only the question's Delete button deletes
    // #69's guard: one request at a time, bounded by 20 s, and the dialog always recovers.
    await once("delete", async () => {
      const res = await withTimeout(deletePiece(item.id));
      if ("error" in res) setError(res.error);
      else onDeleted(item.id);
    });
  }

  return (
    <dialog
      ref={open}
      onClose={onClose}
      // Esc waits until a save or delete has finished, so the dialog and the wardrobe stay in step.
      onCancel={(e) => busy && e.preventDefault()}
      aria-labelledby="edit-title"
      aria-busy={busy}
      className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-2xl bg-surface-bright p-0 text-on-surface shadow-xl backdrop:bg-on-surface/40"
    >
      <div className="max-h-[85svh] overflow-y-auto p-6">
        <div className="flex items-start gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.url} alt="" className="h-24 w-20 shrink-0 rounded-lg object-cover" />
          <div className="min-w-0 flex-1">
            <h2 id="edit-title" className="font-serif text-title-editorial">
              Edit piece
            </h2>
            {item.aiTagged && <p className="mt-1 text-body-sm text-on-surface-variant">Suggested by SOLA. Change anything that&apos;s off.</p>}
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            disabled={busy}
            aria-label="Close"
            className="rounded-full p-2 hover:bg-surface-container disabled:opacity-40"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <label className="mt-6 block">
          <span className="label-caps text-on-surface-variant">Name</span>
          <input
            ref={nameRef}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              // Enter saves, like the Save button (not mid-word in an IME, not while a save is running).
              if (e.key !== "Enter" || e.nativeEvent.isComposing || busy) return;
              e.preventDefault();
              void save();
            }}
            placeholder="e.g. Cream ribbed sweater"
            aria-invalid={missing.includes("name") || undefined}
            aria-describedby={missing.includes("name") ? "edit-name-error" : undefined}
            className={`mt-2 w-full rounded-lg border bg-surface-container-lowest px-4 py-3 text-body-md outline-none ${
              missing.includes("name") ? "border-error" : "border-outline-variant focus:border-blush-deep"
            }`}
          />
        </label>
        <FieldError id="edit-name-error" show={missing.includes("name")} message={PIECE_FIELD_ERRORS.name} />

        <fieldset ref={typeRef} className="mt-6" aria-describedby={missing.includes("type") ? "edit-type-error" : undefined}>
          <legend className="label-caps text-on-surface-variant">Type</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={category === c}
                onClick={() => setCategory(c)}
                className={`rounded-full border px-4 py-2 text-label-md ${
                  category === c ? "border-primary-container bg-primary-container text-white" : "border-blush bg-surface-container-lowest hover:bg-blush-wash"
                }`}
              >
                {CATEGORY_NAMES[c]}
              </button>
            ))}
          </div>
          <FieldError id="edit-type-error" show={missing.includes("type")} message={PIECE_FIELD_ERRORS.type} />
        </fieldset>

        <fieldset ref={colorsRef} className="mt-6" aria-describedby={missing.includes("colors") ? "edit-colors-error" : undefined}>
          <legend className="label-caps text-on-surface-variant">
            Colors (up to 3)
            {/* Seen as "1/3"; heard via the live line below, so the group's name stays the same. */}
            <span aria-hidden="true" className="ml-2 tabular-nums">{colors.length}/3</span>
          </legend>
          <span className="sr-only" aria-live="polite">{`${colors.length} of 3 colors selected`}</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="checkbox"
                aria-checked={colors.includes(c)}
                onClick={() => toggleColor(c)}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-body-sm ${
                  colors.includes(c) ? "border-primary-container ring-1 ring-primary-container" : "border-outline-variant hover:bg-blush-wash"
                }`}
              >
                <span aria-hidden="true" className="h-4 w-4 rounded-full border border-outline-variant" style={{ background: COLOR_SWATCHES[c] }} />
                {colorLabel(c)}
              </button>
            ))}
          </div>
          <FieldError id="edit-colors-error" show={missing.includes("colors")} message={PIECE_FIELD_ERRORS.colors} />
          {/* Always on the page, so the message is announced when it appears. */}
          <p role="status" className="mt-2 text-body-sm text-on-surface-variant empty:mt-0">
            {colorLimit && COLOR_LIMIT_NOTICE}
          </p>
        </fieldset>

        {error && (
          <p role="alert" className="mt-4 text-body-sm text-error">
            {error}
          </p>
        )}

        {/* Sticky so Save stays in reach on a phone without scrolling past every color. */}
        <div className="sticky -bottom-6 -mx-6 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-surface-variant bg-surface-bright px-6 py-4">
          {confirmDelete ? (
            // Asked in place, so one stray tap never deletes a piece.
            <div role="group" aria-labelledby="delete-question" className="flex w-full flex-wrap items-center justify-between gap-3">
              <p id="delete-question" className="font-serif text-[1.05rem]">
                Delete this piece?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  autoFocus
                  onClick={cancelDelete}
                  disabled={busy}
                  className="label-caps inline-flex h-11 items-center rounded-full border border-outline-variant px-5 hover:bg-surface-container disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void remove()}
                  disabled={busy}
                  aria-busy={pending === "delete"}
                  className="label-caps inline-flex h-11 items-center gap-1.5 rounded-full bg-error px-5 text-white hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
                >
                  <Icon name="delete" size={16} /> {pending === "delete" ? "Deleting…" : "Delete"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                ref={deleteRef}
                type="button"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
                className="label-caps inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-error hover:bg-error-container/40 disabled:opacity-50"
              >
                <Icon name="delete" size={16} /> Delete piece
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy}
                aria-busy={isSaving}
                className="label-caps inline-flex h-11 items-center gap-2 rounded-full bg-primary-container px-6 text-white hover:bg-[#363432] disabled:cursor-wait disabled:opacity-60"
              >
                {isSaving && <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none" />}
                {isSaving ? "Saving…" : "Save"}
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}

/** A short message under one field of the edit dialog, announced politely when it appears. */
function FieldError({ id, show, message }: { id: string; show: boolean; message: string }) {
  return (
    <p id={id} role="alert" aria-live="polite" className="mt-2 text-body-sm text-error empty:mt-0">
      {show && message}
    </p>
  );
}
